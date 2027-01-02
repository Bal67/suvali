import base64, copy, json, os, sys, types, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).parents[1]/"backend"))
# The Lambda runtime supplies boto3; unit tests mock the remote service.
if "boto3" not in sys.modules: sys.modules["boto3"]=types.SimpleNamespace(client=lambda *a,**k:None)
if "botocore.config" not in sys.modules: sys.modules["botocore.config"]=types.SimpleNamespace(Config=lambda **k:k)
import nova_handler as h
class FakeDB:
    class exceptions:
        class TransactionCanceledException(Exception): pass
    def __init__(self,block=False):self.calls=[];self.block=block;self.rows={};self.reads=[];self.writes=[]
    def get_item(self,**kw):
        self.reads.append(kw)
        return {"Item":copy.deepcopy(self.rows.get(kw["Key"]["pk"]["S"],{}))}
    def transact_write_items(self,**kw):
        self.calls.append(kw)
        if self.block:raise self.exceptions.TransactionCanceledException()
        # Evaluate every condition against original state; commit all or none.
        draft=copy.deepcopy(self.rows)
        for entry in kw["TransactItems"]:
            u=entry["Update"];pk=u["Key"]["pk"]["S"];v=u["ExpressionAttributeValues"]
            row=draft.setdefault(pk,{"pk":{"S":pk}})
            if ":lease_id" in v:
                if pk in self.rows and int(row["expires_at"]["N"])>int(v[":now"]["N"]):raise self.exceptions.TransactionCanceledException()
                row.update({"expires_at":v[":lease_expiry"],"lease_id":v[":lease_id"]})
                for k in ("menu_json","retrieved_at"):row.pop(k,None)
            else:
                old=int(row.get("used",{"N":"0"})["N"])
                if old>=int(v[":max"]["N"]):raise self.exceptions.TransactionCanceledException()
                row["used"]={"N":str(old+int(v[":one"]["N"]))}
                if ":expiry" in v:row["expires_at"]=v[":expiry"]
        self.rows=draft
    def update_item(self,**kw):
        self.writes.append(kw)
        row=self.rows[kw["Key"]["pk"]["S"]];v=kw["ExpressionAttributeValues"]
        if row.get("lease_id")!=v[":lease_id"] or int(row["expires_at"]["N"])<=int(v[":now"]["N"]):raise RuntimeError("lease expired")
        row.update({"menu_json":v[":data"],"retrieved_at":v[":fetched"],"expires_at":v[":expiry"]})
        row.pop("lease_id")
class FakeModel:
    def __init__(self,text='{"candidates":[{"label":"Pizza","typicalIngredients":["wheat","milk"]}]}',stop="end_turn"):
        self.calls=[];self.text=text;self.stop=stop
    def converse(self,**kw):
        self.calls.append(kw)
        return {"stopReason":self.stop,"output":{"message":{"content":[{"text":self.text}]}},"usage":{"inputTokens":400,"outputTokens":80}}
IMG=b'\xff\xd8\xff'+b'X'*150+b'\xff\xd9'
ENV={"BUDGET_TABLE":"test","API_ID":"api-test","GUEST_RATE_KEY":"z"*64}
def event(kind="food",token="a.b.c",image=IMG):
    return {"headers":{"Authorization":"Bearer "+token},"body":json.dumps({"kind":kind,"image":base64.b64encode(image).decode()})}
def guest(kind="food",ip="192.0.2.44",hint=None):
    e=event(kind);e["headers"]={};e["requestContext"]={"apiId":"api-test","http":{"method":"POST","sourceIp":ip}}
    if hint is not None:e["body"]=json.dumps({**json.loads(e["body"]),"hint":hint})
    return e
class Tests(unittest.TestCase):
    def test_unauth(self):
        with patch.object(h,"get_clients") as clients:
            with patch.dict(os.environ,ENV):
                e=guest();del e["requestContext"]
                self.assertEqual(h.handler(e,None)["statusCode"],401)
            clients.assert_not_called()
    def test_invalid_json_image_and_kind(self):
        for e in [event("evil"),event(image=b'bad'),{**event(),"body":"{"},{**event(),"body":json.dumps({"kind":[],"image":"x"})}]:
            with patch.object(h,"get_clients") as clients:
                self.assertEqual(h.handler(e,None)["statusCode"],400)
                clients.assert_not_called()
    def test_forged_identity(self):
        with patch.object(h,"authenticate",side_effect=h.Denied),patch.object(h,"get_clients") as clients:
            self.assertEqual(h.handler(event(),None)["statusCode"],401)
            clients.assert_not_called()
    def test_success(self):
        db=FakeDB();model=FakeModel()
        with patch.dict(os.environ,{"BUDGET_TABLE":"test"}),patch.object(h,"authenticate",return_value="hash"),patch.object(h,"get_clients",return_value=(db,model)):
            r=h.handler(event(),None)
            self.assertEqual(r["statusCode"],200)
            self.assertEqual(json.loads(r["body"])["candidates"][0]["label"],"Pizza")
            self.assertEqual(len(db.calls),1);self.assertEqual(len(model.calls),1)
            tx=db.calls[0]["TransactItems"]
            self.assertEqual(len(tx),3)
            self.assertEqual(tx[0]["Update"]["Key"],{"pk":{"S":"lifetime"}})
            self.assertEqual(tx[0]["Update"]["ExpressionAttributeValues"][":max"]["N"],"2499")
            self.assertEqual(tx[1]["Update"]["ExpressionAttributeValues"][":max"]["N"],"10")
            self.assertEqual(model.calls[0]["modelId"],h.MODEL)
            self.assertEqual(model.calls[0]["inferenceConfig"]["maxTokens"],h.FOOD_OUTPUT)
    def test_budget_block(self):
        db=FakeDB(True);model=FakeModel()
        with patch.dict(os.environ,{"BUDGET_TABLE":"test"}),patch.object(h,"authenticate",return_value="hash"),patch.object(h,"get_clients",return_value=(db,model)):
            self.assertEqual(h.handler(event(),None)["statusCode"],429)
            self.assertFalse(model.calls)
    def test_ocr(self):
        for kind in ["label","menu"]:
            db=FakeDB();model=FakeModel('{"text":"Contains milk. May contain peanuts."}')
            with patch.dict(os.environ,{"BUDGET_TABLE":"test"}),patch.object(h,"authenticate",return_value="hash"),patch.object(h,"get_clients",return_value=(db,model)):
                r=h.handler(event(kind),None)
                self.assertEqual(r["statusCode"],200);self.assertIn("May contain peanuts",json.loads(r["body"])["text"])
    def test_incomplete_response_rejected(self):
        db=FakeDB();model=FakeModel(stop="max_tokens")
        with patch.dict(os.environ,{"BUDGET_TABLE":"test"}),patch.object(h,"authenticate",return_value="hash"),patch.object(h,"get_clients",return_value=(db,model)):
            self.assertEqual(h.handler(event(),None)["statusCode"],503)
            self.assertEqual(len(db.calls),1);self.assertEqual(len(model.calls),1)
    def test_normalize_malformed_data(self):
        self.assertEqual(h.normalize("food",{"candidates":[{"label":"A","typicalIngredients":["wheat",7]},{"label":"a","typicalIngredients":["soy"]},42]}),{"candidates":[{"label":"A","identity":"ambiguous","alternatives":[],"visualClues":[],"typicalIngredients":["wheat"]}],"scene":"food","issue":"none","truncated":False})
        with self.assertRaises(ValueError): h.normalize("label",{"text":42})
    def test_guest_success_and_atomic_limits(self):
        db=FakeDB();model=FakeModel()
        with patch.dict(os.environ,ENV),patch.object(h,"get_clients",return_value=(db,model)):
            r=h.handler(guest(hint="sweet preparation"),None)
            self.assertEqual(r["statusCode"],200)
            tx=db.calls[0]["TransactItems"]
            self.assertEqual([x["Update"]["ExpressionAttributeValues"][":max"]["N"] for x in tx],["2499","60","6",str(h.MONTHLY_METERED_LIMIT-h.FOOD_WEIGHT*h.UNIT_COST_MICRO_USD+1)])
            self.assertNotIn("192.0.2.44",json.dumps(tx))
            self.assertNotIn("expires_at",tx[0]["Update"]["UpdateExpression"])
            self.assertIn("sweet preparation",model.calls[0]["messages"][0]["content"][1]["text"])
    def test_network_key_and_spoofing(self):
        with patch.dict(os.environ,ENV):
            e=guest();k=h.guest_network(e,"2026-12-23")
            e["headers"]={"X-Forwarded-For":"203.0.113.9"}
            self.assertEqual(k,h.guest_network(e,"2026-12-23"))
            self.assertNotEqual(k,h.guest_network(e,"2026-12-24"))
            self.assertEqual(h.guest_network(guest(ip="2001:db8:1:2::1"),"d"),h.guest_network(guest(ip="2001:db8:1:2::9"),"d"))
    def test_guest_limit(self):
        db=FakeDB(True);model=FakeModel()
        with patch.dict(os.environ,ENV),patch.object(h,"get_clients",return_value=(db,model)):
            self.assertEqual(h.handler(guest(),None)["statusCode"],429)
            self.assertFalse(model.calls)
    def test_invalid_bearer_not_downgraded(self):
        e=guest();e["headers"]={"authorization":"Bearer forged"}
        with patch.dict(os.environ,ENV),patch.object(h,"get_clients") as c:
            self.assertEqual(h.handler(e,None)["statusCode"],401);c.assert_not_called()
    def test_bad_hints(self):
        with patch.dict(os.environ,ENV),patch.object(h,"get_clients") as c:
            for e in [guest("label",hint="foo"),guest(hint="a"*121),guest(hint="hello\nworld"),guest(hint={"x":1}),{**guest(),"body":123}]:
                self.assertEqual(h.handler(e,None)["statusCode"],400)
            c.assert_not_called()
    def test_visual_clues_bounded(self):
        d=h.normalize("food",{"candidates":[{"label":"Apple","visualClues":["red peel","gloss",42,"fourth"],"typicalIngredients":["apple"]}]})
        self.assertEqual(d["candidates"][0]["visualClues"],["red peel","gloss"])
        self.assertEqual(h.normalize("food",{"candidates":[]}),{"candidates":[],"scene":"unclear","issue":"none","truncated":False})

    def test_grounded_lookup_and_reservations(self):
        class Grounded(FakeModel):
            def converse(self,**kw):
                self.calls.append(kw)
                return {"stopReason":"end_turn","output":{"message":{"content":[{"text":json.dumps({"found":True,"restaurant":"Cafe","location":"Houston, TX","scope":"location","items":[{"name":"Salad","description":"Lettuce"},{"name":"Soup","description":"Cream"}]})},{"citationsContent":{"citations":[{"location":{"web":{"url":"https://example.com/menu?dinner=1"}}}]}}]}}}
        e=guest();e["body"]=json.dumps({"kind":"restaurant","restaurantName":"Cafe","location":"Houston, TX"})
        db=FakeDB();model=Grounded()
        with patch.dict(os.environ,ENV),patch.object(h,"get_clients",return_value=(db,model)):
            r=h.handler(e,None)
        self.assertEqual(r["statusCode"],200)
        d=json.loads(r["body"]);self.assertTrue(d["found"]);self.assertEqual(d["items"][1]["name"],"Soup")
        self.assertEqual(d["sources"],["https://example.com/menu?dinner=1"])
        tx=db.calls[0]["TransactItems"]
        self.assertEqual(len(tx),8)
        self.assertEqual(tx[0]["Update"]["ExpressionAttributeValues"][":one"]["N"],"20")
        self.assertEqual(tx[0]["Update"]["ExpressionAttributeValues"][":max"]["N"],"2481")
        self.assertNotIn("expires_at",tx[3]["Update"]["UpdateExpression"])
        self.assertEqual(model.calls[0]["toolConfig"],{"tools":[{"systemTool":{"name":"nova_grounding"}}]})
        self.assertEqual(model.calls[0]["inferenceConfig"]["maxTokens"],1100)
    def test_hackathon_lookup_limits_and_atomic_boundary(self):
        for identity, expected in [
            ({"user":"signed-in"},[2481,10,120,80,6,h.MONTHLY_METERED_LIMIT-20*h.UNIT_COST_MICRO_USD+1]),
            ({"guest":"network"},[2481,60,6,120,80,4,h.MONTHLY_METERED_LIMIT-20*h.UNIT_COST_MICRO_USD+1]),
        ]:
            db=FakeDB()
            with patch.dict(os.environ,ENV):
                h.reserve(db, day="2026-12-23", lookup=True, **identity)
            updates=[x["Update"] for x in db.calls[0]["TransactItems"]]
            self.assertEqual([int(u["ExpressionAttributeValues"][":max"]["N"]) for u in updates],expected)
            for u in updates:
                key=u["Key"]["pk"]["S"]
                vals=u["ExpressionAttributeValues"]
                maximum=int(vals[":max"]["N"])
                weight=int(vals[":one"]["N"])
                self.assertEqual(u["ConditionExpression"],"attribute_not_exists(#n) OR #n < :max")
                self.assertEqual(maximum+weight-1,2500 if key=="lifetime" else h.MONTHLY_METERED_LIMIT if key.startswith(h.SPEND_PREFIX) else maximum)
                self.assertEqual(weight,20 if key=="lifetime" else 20*h.UNIT_COST_MICRO_USD if key.startswith(h.SPEND_PREFIX) else 1)
                self.assertEqual("expires_at" in u["UpdateExpression"],key not in ("lifetime","lookup-lifetime"))
            self.assertEqual(int(updates[0]["ExpressionAttributeValues"][":max"]["N"])+20-1,2500)

    def test_grounding_requires_citation(self):
        t={"found":True,"restaurant":"Cafe","location":"Houston","scope":"location","items":[{"name":"Pizza","description":"Cheese"}]}
        res={"stopReason":"end_turn","output":{"message":{"content":[{"text":json.dumps(t)}]}}}
        self.assertFalse(h.lookup_result(res)["found"])
        res["output"]["message"]["content"].append({"citationsContent":{"citations":[{"location":{"web":{"url":"https://127.0.0.1/menu"}}}]}})
        self.assertFalse(h.lookup_result(res)["found"])
    def test_lookup_invalid_or_exhausted_never_invokes(self):
        e=guest();e["body"]=json.dumps({"kind":"restaurant","restaurantName":"Cafe","location":"Houston","allergies":["Milk"]})
        with patch.dict(os.environ,ENV),patch.object(h,"get_clients") as c:
            self.assertEqual(h.handler(e,None)["statusCode"],400);c.assert_not_called()
        del_data=json.loads(e["body"]);del del_data["allergies"];e["body"]=json.dumps(del_data)
        db=FakeDB(True);model=FakeModel()
        with patch.dict(os.environ,ENV),patch.object(h,"get_clients",return_value=(db,model)):
            self.assertEqual(h.handler(e,None)["statusCode"],429);self.assertFalse(model.calls)
    def test_sdk_fallback_only_on_local_shape_validation(self):
        class ParamValidationError(Exception):pass
        class Model:
            def converse(self,**kw):raise ParamValidationError()
        result={"stopReason":"end_turn","output":{"message":{"content":[{"text":'{"found":false}'}]}}}
        with patch.object(h,"converse_grounding_wire",return_value=result) as wire:
            self.assertFalse(h.infer_restaurant(Model(),"Cafe","Houston")["found"])
            self.assertEqual(wire.call_count,1)
        class AccessDenied(Exception):pass
        class Blocked:
            def converse(self,**kw):raise AccessDenied()
        with patch.object(h,"converse_grounding_wire") as wire:
            with self.assertRaises(AccessDenied):h.infer_restaurant(Blocked(),"Cafe","Houston")
            wire.assert_not_called()
class MenuCacheTests(unittest.TestCase):
    MENU={"provider":"Amazon Nova 2 Lite","kind":"restaurant","found":True,"restaurant":"Cafe","location":"Houston, TX","scope":"location","items":[{"name":"Soup","description":"Cream"}],"sources":["https://example.com/menu"]}
    def restaurant_event(self, name="Cafe", location="Houston, TX", signed=False):
        e=event() if signed else guest()
        e["body"]=json.dumps({"kind":"restaurant","restaurantName":name,"location":location})
        return e
    def use(self,db,model,clock=1800000000):
        from contextlib import ExitStack
        stack=ExitStack()
        stack.enter_context(patch.dict(os.environ,ENV))
        stack.enter_context(patch.object(h,"get_clients",return_value=(db,model)))
        stack.enter_context(patch.object(h,"utc_now",return_value=clock))
        stack.enter_context(patch.object(h,"authenticate",return_value="account_hash"))
        return stack
    def test_shared_hit_preserves_citations_and_avoids_paid_quota(self):
        db=FakeDB();model=FakeModel()
        with self.use(db,model),patch.object(h,"infer_restaurant",return_value={**self.MENU,"private":"do not store"}) as infer:
            first=h.handler(self.restaurant_event(),None)
            second=h.handler(self.restaurant_event("  CAFE  ","Houston,   tx",signed=True),None)
            self.assertEqual(first["statusCode"],200);self.assertEqual(second["statusCode"],200)
            a,b=map(lambda r:json.loads(r["body"]),(first,second))
            self.assertEqual(a["cacheStatus"],"miss");self.assertEqual(b["cacheStatus"],"hit")
            self.assertEqual(a["sources"],b["sources"]);self.assertEqual(a["retrievedAt"],b["retrievedAt"])
            self.assertEqual(a["expiresAt"]-a["retrievedAt"],h.CACHE_TTL)
            self.assertEqual(infer.call_count,1)
            self.assertEqual(db.rows["lifetime"]["used"]["N"],"20")
            self.assertEqual(db.rows["lookup-lifetime"]["used"]["N"],"1")
            self.assertEqual(db.rows["cache-hit-lifetime"]["used"]["N"],"1")
            row=db.rows[h.cache_key("Cafe","Houston, TX")]
            self.assertNotIn("private",row["menu_json"]["S"]);self.assertNotIn("account_hash",json.dumps(row))
            self.assertEqual(len(db.writes),1);self.assertTrue(all(r["ConsistentRead"] for r in db.reads))
    def test_location_isolated(self):
        db=FakeDB()
        with self.use(db,FakeModel()),patch.object(h,"infer_restaurant",return_value=self.MENU) as paid:
            self.assertEqual(h.handler(self.restaurant_event(),None)["statusCode"],200)
            self.assertEqual(h.handler(self.restaurant_event(location="Dallas, TX"),None)["statusCode"],200)
            self.assertEqual(paid.call_count,2)
            self.assertNotEqual(h.cache_key("Cafe","Houston, TX"),h.cache_key("Cafe","Dallas, TX"))
    def test_expired_snapshot_is_never_served_even_if_ttl_not_deleted(self):
        db=FakeDB()
        with self.use(db,FakeModel()),patch.object(h,"infer_restaurant",return_value=self.MENU):
            h.handler(self.restaurant_event(),None)
        with self.use(db,FakeModel(),1800000000+h.CACHE_TTL),patch.object(h,"infer_restaurant",return_value=self.MENU) as paid:
            r=h.handler(self.restaurant_event(),None)
            self.assertEqual(json.loads(r["body"])["cacheStatus"],"miss")
            self.assertEqual(paid.call_count,1)
    def test_no_cited_menu_negative_cache_is_short_and_still_no_menu(self):
        db=FakeDB();none={**self.MENU,"found":False}
        with self.use(db,FakeModel()),patch.object(h,"infer_restaurant",return_value=none) as paid:
            a=json.loads(h.handler(self.restaurant_event(),None)["body"])
            b=json.loads(h.handler(self.restaurant_event(),None)["body"])
            self.assertFalse(a["found"]);self.assertFalse(b["found"])
            self.assertEqual(a["expiresAt"]-a["retrievedAt"],h.CACHE_NEGATIVE_TTL)
            self.assertEqual(b["sources"],[]);self.assertEqual(paid.call_count,1)
    def test_duplicate_inflight_search_only_one_paid_call(self):
        db=FakeDB()
        with self.use(db,FakeModel()):
            def invoke(*args):
                in_flight=h.handler(self.restaurant_event(signed=True),None)
                self.assertEqual(in_flight["statusCode"],409)
                return self.MENU
            with patch.object(h,"infer_restaurant",side_effect=invoke) as paid:
                self.assertEqual(h.handler(self.restaurant_event(),None)["statusCode"],200)
                self.assertEqual(paid.call_count,1)
                self.assertEqual(db.rows["lookup-lifetime"]["used"]["N"],"1")
    def test_paid_cap_exhausted_cache_remains_available_but_miss_is_blocked(self):
        db=FakeDB()
        with self.use(db,FakeModel()),patch.object(h,"infer_restaurant",return_value=self.MENU) as paid:
            h.handler(self.restaurant_event(),None)
            db.rows["lookup-lifetime"]["used"]["N"]=str(h.LOOKUP_LIFETIME_LIMIT)
            self.assertEqual(h.handler(self.restaurant_event(),None)["statusCode"],200)
            self.assertEqual(h.handler(self.restaurant_event("Different Cafe"),None)["statusCode"],429)
            self.assertEqual(paid.call_count,1)
            self.assertNotIn(h.cache_key("Different Cafe","Houston, TX"),db.rows)
    def test_cache_hard_cap_and_corrupt_snapshot_fail_without_paid_retry(self):
        db=FakeDB()
        with self.use(db,FakeModel()),patch.object(h,"infer_restaurant",return_value=self.MENU) as paid:
            h.handler(self.restaurant_event(),None)
            db.rows["cache-hit-lifetime"]={"used":{"N":str(h.CACHE_HIT_LIFETIME)}}
            self.assertEqual(h.handler(self.restaurant_event(),None)["statusCode"],429)
            db.rows[h.cache_key("Cafe","Houston, TX")]["menu_json"]["S"]='{"found":true}'
            self.assertEqual(h.handler(self.restaurant_event(),None)["statusCode"],503)
            self.assertEqual(paid.call_count,1)
    def test_failed_cache_write_never_retries_model(self):
        db=FakeDB()
        with self.use(db,FakeModel()),patch.object(h,"infer_restaurant",return_value=self.MENU) as paid,patch.object(db,"update_item",side_effect=RuntimeError("failed")):
            self.assertEqual(h.handler(self.restaurant_event(),None)["statusCode"],503)
            self.assertEqual(h.handler(self.restaurant_event(),None)["statusCode"],409)
            self.assertEqual(paid.call_count,1)

class PlacesTests(unittest.TestCase):
    def place_event(self,**kw):
        e=guest();e['body']=json.dumps({'kind':'places','query':'Little V',**kw});return e
    def test_place_reservation_and_label_data(self):
        from unittest.mock import Mock
        db=FakeDB();places=Mock();places.suggest.return_value={'PricingBucket':'Label','ResultItems':[
          {'SuggestResultItemType':'Place','Title':'Little V','Place':{'PlaceType':'PointOfInterest','PlaceId':'not-returned','Address':{'Label':'Little V, 2640 E League City Pkwy, League City, TX'}}},
          {'SuggestResultItemType':'Place','Title':'Street','Place':{'PlaceType':'Street','Address':{'Label':'Street'}}},
          {'SuggestResultItemType':'Query','Title':'Restaurant'},
          {'SuggestResultItemType':'Place','Title':'Little V','Place':{'PlaceType':'PointOfInterest','Address':{'Label':'Little V, 2640 E League City Pkwy, League City, TX'}}}]}
        with patch.dict(os.environ,ENV),patch.object(h.boto3,'client',side_effect=[db,places]):
            out=h.handler(self.place_event(area='League City, TX'),None)
        self.assertEqual(out['statusCode'],200)
        self.assertEqual(json.loads(out['body'])['items'],[{'name':'Little V','address':'2640 E League City Pkwy, League City, TX'}])
        clauses=db.calls[0]['TransactItems'];keys=[x['Update']['Key']['pk']['S'] for x in clauses]
        self.assertEqual(keys[0],'places-lifetime');self.assertNotIn('lifetime',keys);self.assertNotIn(':expiry',clauses[0]['Update']['ExpressionAttributeValues'])
        self.assertNotIn('Little V',json.dumps(db.calls));self.assertNotIn('192.0.2.44',json.dumps(db.calls))
        self.assertEqual(places.suggest.call_count,1)
        self.assertEqual(places.suggest.call_args.kwargs,{'QueryText':'Little V restaurant League City, TX','MaxResults':12,'IntendedUse':'SingleUse','Filter':{'BoundingBox':[-180,-90,180,90]}})
    def test_invalid_or_exhausted_never_calls_places(self):
        from unittest.mock import Mock
        db=FakeDB(True);places=Mock()
        with patch.dict(os.environ,ENV),patch.object(h.boto3,'client',return_value=db) as client:
            for kw in [{'query':'ab'},{'bias':[999,0]},{'bias':[True,1]},{'bias':[0,float('nan')]},{'profile':['Milk']},{'area':'a\n'}]:
                self.assertEqual(h.handler(self.place_event(**kw),None)['statusCode'],400)
            client.assert_not_called()
        with patch.dict(os.environ,ENV),patch.object(h.boto3,'client',return_value=db) as client:
            self.assertEqual(h.handler(self.place_event(),None)['statusCode'],429);self.assertEqual(client.call_count,1)
        places.suggest.assert_not_called()
    def test_bias_rounded_and_no_additional_features(self):
        from unittest.mock import Mock
        db=FakeDB();places=Mock();places.suggest.return_value={'ResultItems':[]}
        with patch.dict(os.environ,ENV),patch.object(h.boto3,'client',side_effect=[db,places]):
            self.assertEqual(h.handler(self.place_event(bias=[-95.4111,29.78321]),None)['statusCode'],200)
        self.assertEqual(places.suggest.call_args.kwargs['BiasPosition'],[-95.4,29.8]);self.assertNotIn('AdditionalFeatures',places.suggest.call_args.kwargs)
    def test_signed_in_uses_person_quota_and_lifetime_boundary(self):
        from unittest.mock import Mock
        db=FakeDB();db.rows['places-lifetime']={'pk':{'S':'places-lifetime'},'used':{'N':str(h.PLACES_LIFETIME_LIMIT-1)}}
        places=Mock();places.suggest.return_value={'ResultItems':[]};e=self.place_event();e['headers']={'Authorization':'Bearer a.b.c'}
        with patch.dict(os.environ,ENV),patch.object(h,'authenticate',return_value='hashed'),patch.object(h.boto3,'client',side_effect=[db,places,db]):
            self.assertEqual(h.handler(e,None)['statusCode'],200);self.assertEqual(h.handler(e,None)['statusCode'],429)
        self.assertEqual(places.suggest.call_count,1);self.assertEqual(int(db.rows['places-lifetime']['used']['N']),h.PLACES_LIFETIME_LIMIT)
        self.assertTrue(any(k.startswith('places-user:') for k in db.rows))

if __name__=="__main__":unittest.main()
