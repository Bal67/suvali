"""Multi-view recognition tests: bounded inputs, outputs, spend and backward compatibility."""
import base64,json,unittest,copy,io
from unittest.mock import patch
from test_nova_handler import h,FakeDB,FakeModel,ENV,guest,event

class RecognitionV2(unittest.TestCase):
    def test_one_call_five_views_weighted_reservation(self):
        e=guest()
        body=json.loads(e["body"])
        body["detailImages"]=[body["image"]]*4
        e["body"]=json.dumps(body)
        db=FakeDB(); model=FakeModel(json.dumps({"scene":"food","candidates":[{"label":"Rice","bbox":[20,10,500,600],"identity":"ambiguous","alternatives":["Spanish rice"],"typicalIngredients":["rice"]}]}))
        with patch.dict("os.environ",ENV),patch.object(h,"get_clients",return_value=(db,model)):
            res=h.handler(e,None)
        self.assertEqual(res["statusCode"],200)
        data=json.loads(res["body"])
        self.assertEqual(data["recognitionVersion"],2)
        self.assertEqual(data["viewCount"],5)
        self.assertEqual(data["candidates"][0]["bbox"],[20,10,500,600])
        self.assertEqual(len(model.calls),1)
        content=model.calls[0]["messages"][0]["content"]
        self.assertEqual(len(content),6)
        self.assertEqual(sum("image" in c for c in content),5)
        self.assertEqual(model.calls[0]["inferenceConfig"]["maxTokens"],h.FOOD_OUTPUT)
        self.assertEqual(db.calls[0]["TransactItems"][0]["Update"]["ExpressionAttributeValues"][":one"]["N"],"2")
    def test_qwen_operator_model_one_call_and_three_units(self):
        e=guest();body=json.loads(e["body"]);body["detailImages"]=[body["image"]]*4;e["body"]=json.dumps(body)
        class Qwen(FakeModel):
            def invoke_model(self,**kw):
                self.calls.append(kw)
                payload=json.loads(kw["body"])
                self.assertions=payload
                answer={"scene":"food","candidates":[{"label":"Roasted peanuts","identity":"distinct","typicalIngredients":["peanuts"]}]}
                return {"body":io.BytesIO(json.dumps({"choices":[{"finish_reason":"stop","message":{"content":json.dumps(answer)}}],"usage":{"prompt_tokens":2000,"completion_tokens":500}}).encode())}
            def converse(self,**kw):
                raise AssertionError("No automatic fallback")
        model=Qwen();db=FakeDB()
        with patch.dict("os.environ",{**ENV,"FOOD_MODEL_ID":h.QWEN_MODEL}),patch.object(h,"get_clients",return_value=(db,model)) as clients:
            r=h.handler(e,None)
        self.assertEqual(r["statusCode"],200)
        out=json.loads(r["body"]);self.assertEqual(out["provider"],h.QWEN_PROVIDER)
        self.assertEqual(out["usage"],{"inputTokens":2000,"outputTokens":500})
        self.assertEqual(out["candidates"][0]["label"],"Roasted peanuts")
        self.assertEqual(len(model.calls),1);self.assertEqual(model.calls[0]["modelId"],h.QWEN_MODEL)
        content=model.assertions["messages"][1]["content"]
        self.assertEqual(len(content),6);self.assertEqual(content[0]["image_url"]["url"],"data:image/jpeg;base64,"+body["image"])
        self.assertEqual(db.calls[0]["TransactItems"][0]["Update"]["ExpressionAttributeValues"][":one"]["N"],"3")
        self.assertEqual(db.calls[0]["TransactItems"][-1]["Update"]["ExpressionAttributeValues"][":one"]["N"],str(3*h.UNIT_COST_MICRO_USD))
        clients.assert_called_once_with(lookup=True)
    def test_qwen_does_not_change_ocr_or_accept_client_model(self):
        e=guest("label");db=FakeDB();model=FakeModel('{"text":"Ingredients: salt."}')
        with patch.dict("os.environ",{**ENV,"FOOD_MODEL_ID":h.QWEN_MODEL}),patch.object(h,"get_clients",return_value=(db,model)):
            r=h.handler(e,None)
        self.assertEqual(r["statusCode"],200);self.assertEqual(model.calls[0]["modelId"],h.MODEL)
        e=guest();b=json.loads(e["body"]);b["modelId"]=h.QWEN_MODEL;e["body"]=json.dumps(b)
        with patch.dict("os.environ",ENV),patch.object(h,"get_clients") as clients:
            self.assertEqual(h.handler(e,None)["statusCode"],400);clients.assert_not_called()
        with patch.dict("os.environ",{**ENV,"FOOD_MODEL_ID":"unapproved"}),patch.object(h,"get_clients") as clients:
            self.assertEqual(h.handler(guest(),None)["statusCode"],503);clients.assert_not_called()
    def test_qwen_failure_reserves_once_no_fallback(self):
        class Failed(FakeModel):
            def invoke_model(self,**kw):
                self.calls.append(kw)
                return {"body":io.BytesIO(b'{"choices":[{"finish_reason":"length"}]}')}
            def converse(self,**kw):
                raise AssertionError("No automatic fallback")
        db=FakeDB();model=Failed()
        with patch.dict("os.environ",{**ENV,"FOOD_MODEL_ID":h.QWEN_MODEL}),patch.object(h,"get_clients",return_value=(db,model)):
            r=h.handler(guest(),None)
        self.assertEqual(r["statusCode"],503);self.assertEqual(len(model.calls),1)
        self.assertEqual(db.calls[0]["TransactItems"][0]["Update"]["ExpressionAttributeValues"][":one"]["N"],"3")
    def test_bad_detail_images_rejected_before_spend(self):
        for kind, mode in [("food","empty"),("food","too_many"),("food","bad_jpeg"),("food","too_large"),("label","valid")]:
            e=guest(kind);b=json.loads(e["body"])
            b["detailImages"]={"empty":[],"too_many":[b["image"]]*5,"bad_jpeg":["not jpeg"],"too_large":[base64.b64encode(b"\xff\xd8\xff"+b"x"*300000+b"\xff\xd9").decode()]*3,"valid":[b["image"]]}[mode]
            e["body"]=json.dumps(b)
            with patch.dict("os.environ",ENV),patch.object(h,"get_clients") as clients:
                self.assertEqual(h.handler(e,None)["statusCode"],400)
                clients.assert_not_called()
    def test_normalization_bounds_and_no_food(self):
        obj={"scene":"food","candidates":[{"label":"Rice","bbox":[0,0,400,400],"alternatives":["Spanish rice","rice","Spanish rice","Fried rice"]},{"label":"Rice","bbox":[500,500,1000,1000]},{"label":"Rice","bbox":[0,0,400,400]},{"label":"Unknown","identity":"unknown","bbox":[0,0,1100,1000],"typicalIngredients":["soy"]}]}
        n=h.normalize("food",obj);self.assertEqual(len(n["candidates"]),3)
        self.assertEqual(n["candidates"][0]["alternatives"],["Spanish rice"])
        self.assertNotIn("bbox",n["candidates"][2]);self.assertEqual(n["candidates"][2]["typicalIngredients"],[])
        obj["scene"]="not_food";self.assertEqual(h.normalize("food",obj)["candidates"],[])
        n=h.normalize("food",{"candidates":[{"label":"Food "+str(i)} for i in range(9)]})
        self.assertEqual(len(n["candidates"]),8);self.assertTrue(n["truncated"])
    def test_ocr_uses_original_one_image_and_token_budget(self):
        e=guest("label");db=FakeDB();model=FakeModel('{"text":"Ingredients: salt."}')
        with patch.dict("os.environ",ENV),patch.object(h,"get_clients",return_value=(db,model)):
            r=h.handler(e,None)
        self.assertEqual(r["statusCode"],200)
        self.assertEqual(model.calls[0]["inferenceConfig"]["maxTokens"],600)
        self.assertEqual(len(model.calls[0]["messages"][0]["content"]),2)
        self.assertEqual(db.calls[0]["TransactItems"][0]["Update"]["ExpressionAttributeValues"][":one"]["N"],"1")

if __name__=="__main__":unittest.main()
