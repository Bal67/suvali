"""Offline service contract, adversarial and Jimmy Changas regression tests.

No actual model/service calls. The fake transaction checks conditional writes
against a snapshot before committing, modeling atomicity and repeat prevention.
"""
import copy,json,os,unittest
from unittest.mock import patch,MagicMock
from test_nova_handler import h, FakeDB, FakeModel, ENV, event, guest

DAY="2026-12-29"
VENUE={"restaurantName":"Jimmy Changas","restaurantLocation":"Houston, TX","hint":""}
EXPECTED=["Spanish rice","Refried beans"]
COMPONENTS={"candidates":[{"label":"Spanish rice","region":"bottom left","visualClues":["orange grains"],"typicalIngredients":["rice"]},{"label":"Refried beans","region":"top left","visualClues":["brown mash"],"typicalIngredients":["pinto beans"]},{"label":"Unidentified food","region":"right","visualClues":["partly eaten"],"typicalIngredients":[]}]}

class FoodDB(FakeDB):
    def transact_write_items(self,**kw):
        self.calls.append(kw)
        if self.block:raise self.exceptions.TransactionCanceledException()
        draft=copy.deepcopy(self.rows)
        for e in kw["TransactItems"]:
            u=e["Update"];pk=u["Key"]["pk"]["S"];v=u["ExpressionAttributeValues"]
            row=draft.setdefault(pk,{"pk":{"S":pk}})
            if ":one" in v and ":max" in v:
                old=int(row.get("used",{"N":"0"})["N"])
                if old>=int(v[":max"]["N"]):raise self.exceptions.TransactionCanceledException()
                row["used"]=h.N(old+int(v[":one"]["N"]))
                if ":expiry" in v:row["expires_at"]=v[":expiry"]
            elif pk.startswith(h.FOOD_PREFIX+"receipt:"):
                if pk in self.rows:raise self.exceptions.TransactionCanceledException()
                row["expires_at"]=v[":t"]
            elif pk.startswith(h.FOOD_PREFIX+"metrics"):
                for field,key in [("reviews",":one"),("predicted",":p"),("agreed",":a"),("removed",":r"),("added",":n"),("changed",":c")]:
                    row[field]=h.N(int(row.get(field,h.N(0))["N"])+int(v[key]["N"]))
                if ":t" in v:row["expires_at"]=v[":t"]
            elif pk.startswith(h.FOOD_PREFIX+"scope:"):
                if int(row.get("version",h.N(0))["N"])!=int(v[":prev"]["N"]):raise self.exceptions.TransactionCanceledException()
                row.update(records=v[":r"],version=v[":next"],expires_at=v[":t"])
            else:raise AssertionError("unexpected transaction key "+pk)
        self.rows=draft
    def update_item(self,**kw):
        k=kw["Key"]["pk"]["S"];v=kw["ExpressionAttributeValues"]
        assert k.startswith(h.FOOD_PREFIX+"usda:")
        self.rows[k]={"pk":h.S(k),"references":v[":refs"],"expires_at":v[":ttl"]}

class FoodTests(unittest.TestCase):
    def setUp(self):
        self.env=patch.dict(os.environ,{**ENV,"FDC_API_KEY":""});self.env.start();self.addCleanup(self.env.stop)
        self.db=FoodDB();self.scope=h.food_scope(VENUE)
    def review(self,user,labels=EXPECTED,share=True,scope=None):
        receipt=h.food_receipt([{"label":"Taco Rice Bowl"}],scope or self.scope,user)
        return h.review_food(self.db,receipt,{"labels":labels,"share":share},user,None,DAY)
    def test_jimmy_components_contract_one_inference(self):
        e=event();data=json.loads(e["body"]);data.update(restaurantName=VENUE["restaurantName"],restaurantLocation=VENUE["restaurantLocation"]);e["body"]=json.dumps(data)
        model=FakeModel(json.dumps(COMPONENTS))
        with patch.object(h,"authenticate",return_value="account-1"),patch.object(h,"get_clients",return_value=(self.db,model)):
            r=h.handler(e,None)
        self.assertEqual(r["statusCode"],200)
        out=json.loads(r["body"]);self.assertEqual(out["recognitionMode"],"components")
        self.assertEqual([c["label"] for c in out["candidates"]],EXPECTED+["Unidentified food"])
        self.assertEqual(len(model.calls),1);self.assertEqual(model.calls[0]["modelId"],h.MODEL)
        self.assertEqual(model.calls[0]["inferenceConfig"]["maxTokens"],h.FOOD_OUTPUT)
        prompt=model.calls[0]["messages"][0]["content"][1]["text"]
        for term in ("independent visible food components","separate rice and bean portions","Jimmy Changas","instead of guessing"):
            self.assertIn(term,prompt)
        self.assertNotIn("Taco Rice Bowl",[c["label"] for c in out["candidates"]])
        self.assertTrue(out["reviewReceipt"])
    @unittest.skipUnless(os.environ.get("ALLERWISE_JIMMY_FIXTURE"),"private screenshot fixture not supplied")
    def test_private_uploaded_screenshot_payload_with_mock_inference(self):
        import io
        from PIL import Image
        with Image.open(os.environ["ALLERWISE_JIMMY_FIXTURE"]) as im:
            im.thumbnail((1400,1400))
            buf=io.BytesIO();im.convert("RGB").save(buf,format="JPEG",quality=72)
        img=buf.getvalue()
        model=FakeModel(json.dumps(COMPONENTS))
        e=event(image=img);data=json.loads(e["body"]);data.update(restaurantName=VENUE["restaurantName"],restaurantLocation=VENUE["restaurantLocation"]);e["body"]=json.dumps(data)
        with patch.object(h,"authenticate",return_value="a"),patch.object(h,"get_clients",return_value=(self.db,model)):
            r=h.handler(e,None)
        self.assertEqual(r["statusCode"],200)
        self.assertEqual(model.calls[0]["messages"][0]["content"][0]["image"]["source"]["bytes"],img)
        self.assertEqual([c["label"] for c in json.loads(r["body"])["candidates"]],EXPECTED+["Unidentified food"])
        self.assertFalse(any("image" in str(row) for row in self.db.rows.values()))
    def test_distinct_accounts_and_scope_retrieval(self):
        self.review("a");self.review("a");self.review("b")
        self.assertEqual(h.food_references(self.db,self.scope),[])
        self.review("c")
        self.assertEqual(h.food_references(self.db,self.scope),sorted(EXPECTED))
        self.assertEqual(h.food_references(self.db,h.food_scope({**VENUE,"restaurantLocation":"Other city"})),[])
        self.assertEqual(h.food_references(self.db,"general","Spanish rice"),["Spanish rice"])
        self.assertEqual(h.food_references(self.db,"general","cake"),[])
        self.assertEqual(h.food_references(self.db,"general"),[])
        # Only validated hints are injected; no data about allergy or ingredients.
        model=FakeModel(json.dumps(COMPONENTS))
        with patch.object(h,"authenticate",return_value="d"),patch.object(h,"get_clients",return_value=(self.db,model)):
            e=event();data=json.loads(e["body"]);data.update(restaurantName=VENUE["restaurantName"],restaurantLocation=VENUE["restaurantLocation"]);e["body"]=json.dumps(data)
            out=json.loads(h.handler(e,None)["body"])
        self.assertEqual(out["referenceCount"],2)
        prompt=model.calls[0]["messages"][0]["content"][1]["text"]
        self.assertIn('"Refried beans"',prompt);self.assertIn("identity hints only",prompt)
        record=str(self.db.rows)
        self.assertNotIn("Jimmy Changas",record);self.assertNotIn("Houston, TX",record);self.assertNotIn("Taco Rice Bowl",record)
    def test_receipt_replay_tamper_expiry_and_actor(self):
        r=h.food_receipt([{"label":"Rice"}],self.scope,"a")
        h.review_food(self.db,r,{"labels":["Rice"],"share":True},"a",None,DAY)
        before=copy.deepcopy(self.db.rows)
        with self.assertRaises(h.Limit):h.review_food(self.db,r,{"labels":["Rice"],"share":True},"a",None,DAY)
        self.assertEqual(before,self.db.rows)
        for invalid,actor in [(r+"a","a"),(r,"b"),("bad","a")]:
            with self.assertRaises(h.Invalid):h.decode_food_receipt(invalid,actor)
        with patch.object(h,"utc_now",return_value=h.utc_now()+3601):
            with self.assertRaises(h.Invalid):h.decode_food_receipt(r,"a")
    def test_share_requires_auth_and_opt_in_preserves_no_community_data(self):
        r=h.food_receipt([{"label":"Rice"}],self.scope,"guest")
        with self.assertRaises(h.Denied):h.review_food(self.db,r,{"labels":["Rice"],"share":True},None,"guest",DAY)
        h.review_food(self.db,r,{"labels":["Rice"],"share":False},None,"guest",DAY)
        self.assertFalse(any(":scope:" in k or ":metrics" in k for k in self.db.rows))
        self.assertNotIn("Rice",str(self.db.rows))
    def test_metrics_aggregate_and_daily_not_accuracy(self):
        self.review("a",["Spanish rice","Refried beans"])
        self.review("b",["Taco Rice Bowl"])
        for k in (h.FOOD_PREFIX+"metrics",h.FOOD_PREFIX+"metrics:"+DAY):
            r=self.db.rows[k]
            self.assertEqual({x:int(r[x]["N"]) for x in ("reviews","predicted","agreed","removed","added","changed")},{"reviews":2,"predicted":2,"agreed":1,"removed":1,"added":2,"changed":1})
        self.assertNotIn("expires_at",self.db.rows["lifetime"])
    def test_usda_cache_and_bound_and_provenance(self):
        payload={"foods":[{"fdcId":123,"description":"Rice, Spanish","dataType":"Survey (FNDDS)","ingredients":"milk"},{"fdcId":124,"description":"Branded item","dataType":"Branded"}]}
        cm=MagicMock();cm.__enter__.return_value.read.return_value=json.dumps(payload).encode()
        with patch.dict(os.environ,{"FDC_API_KEY":"test-key"}),patch.object(h.urllib.request,"urlopen",return_value=cm) as call:
            a=h.food_usda(self.db,"Spanish rice",DAY);b=h.food_usda(self.db,"spanish rice",DAY)
        self.assertEqual(a,b);self.assertEqual(a,[{"fdcId":123,"description":"Rice, Spanish","dataType":"Survey (FNDDS)"}]);self.assertEqual(call.call_count,1)
        self.assertEqual(json.loads(call.call_args.args[0].data)["query"],"Spanish rice")
        self.assertNotIn("ingredients",str(self.db.rows));self.assertNotIn("test-key",str(self.db.rows))
        self.assertNotIn("expires_at",self.db.rows["food-usda-lifetime"])
        self.db.block=True
        with patch.dict(os.environ,{"FDC_API_KEY":"test-key"}),patch.object(h.urllib.request,"urlopen") as call:
            self.assertEqual(h.food_usda(self.db,"Refried beans",DAY),[]);call.assert_not_called()
    def test_expiry_and_malformed_user_data(self):
        for bad in [None,["<script>"],["x@y.com"],["bad\nname"],["a"]*9,[""]]:
            with self.assertRaises(h.Invalid):h.validate_food_labels(bad)
        self.assertEqual(h.validate_food_labels(["Feijão","feijão","Açaí"]),["Feijão","Açaí"])
        for user in ("a","b","c"):self.review(user)
        self.db.rows[h.FOOD_PREFIX+"scope:"+self.scope]["expires_at"]=h.N(0)
        self.assertEqual(h.food_references(self.db,self.scope),[])
    def test_inline_template_contains_current_handler(self):
        from pathlib import Path
        root=Path(__file__).parents[1]/"backend"
        t=json.loads((root/"nova-function.template.json").read_text())
        self.assertEqual(t["Resources"]["Function"]["Properties"]["Code"]["ZipFile"],(root/"nova_handler.py").read_text())

if __name__=="__main__":unittest.main()
