"""Budget guard's atomic boundaries; no real AWS calls."""
import copy,datetime,unittest,os
from unittest.mock import patch,MagicMock
from test_nova_handler import h,FakeDB,FakeModel,ENV,guest
from test_food_intelligence import FoodDB,EXPECTED

DAY="2026-12-30"
MONTH=h.SPEND_PREFIX+"2026-12"

class BudgetGuardTests(unittest.TestCase):
    def setUp(self):
        self.env=patch.dict(os.environ,{**ENV,"FDC_API_KEY":""})
        self.env.start(); self.addCleanup(self.env.stop)
        self.db=FakeDB()
    def used(self,db,key):return int(db.rows[key]["used"]["N"])
    def assert_blocked_unchanged(self,db,fn):
        before=copy.deepcopy(db.rows)
        with self.assertRaises(h.Limit):fn()
        self.assertEqual(db.rows,before)
    def test_weighted_lifetime_exact_boundary_preserves_existing(self):
        self.db.rows["lifetime"]={"used":h.N(2480)}
        h.reserve(self.db,user="a",day=DAY,lookup=True)
        self.assertEqual(self.used(self.db,"lifetime"),2500)
        self.assertEqual(self.used(self.db,MONTH),60_000)
        self.assertNotIn("expires_at",self.db.rows["lifetime"])
        self.assert_blocked_unchanged(self.db,lambda:h.reserve(self.db,user="b",day=DAY))
    def test_monthly_exact_boundary_and_next_month_does_not_reset_lifetime(self):
        self.db.rows["lifetime"]={"used":h.N(296)}
        self.db.rows[MONTH]={"used":h.N(h.MONTHLY_METERED_LIMIT-h.UNIT_COST_MICRO_USD)}
        h.reserve(self.db,guest="a",day=DAY)
        self.assertEqual(self.used(self.db,MONTH),h.MONTHLY_METERED_LIMIT)
        self.assertEqual(self.used(self.db,"lifetime"),297)
        self.assertGreater(int(self.db.rows[MONTH]["expires_at"]["N"])-h.utc_now(),90*86400)
        self.assert_blocked_unchanged(self.db,lambda:h.reserve(self.db,user="b",day=DAY))
        h.reserve(self.db,user="b",day="2027-01-01")
        self.assertEqual(self.used(self.db,h.SPEND_PREFIX+"2027-01"),3000)
        self.assertEqual(self.used(self.db,MONTH),7_000_000)
        self.assertEqual(self.used(self.db,"lifetime"),298)
    def test_month_guard_blocks_model_before_network_invocation(self):
        model=FakeModel()
        actual=h.SPEND_PREFIX+datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m")
        self.db.rows[actual]={"used":h.N(h.MONTHLY_METERED_LIMIT)}
        with patch.object(h,"get_clients",return_value=(self.db,model)):
            response=h.handler(guest(),None)
        self.assertEqual(response["statusCode"],429)
        self.assertEqual(model.calls,[])
        self.assertNotIn("lifetime",self.db.rows)
    def test_places_and_cache_covered_without_model_units(self):
        h.reserve_places(self.db,user="a",guest=None,day=DAY)
        h.reserve_cache_hit(self.db,user="a",guest=None,day=DAY)
        self.assertEqual(self.used(self.db,MONTH),1250)
        self.assertNotIn("lifetime",self.db.rows)
        self.db.rows[MONTH]["used"]=h.N(h.MONTHLY_METERED_LIMIT)
        self.assert_blocked_unchanged(self.db,lambda:h.reserve_places(self.db,"b",None,DAY))
        self.assert_blocked_unchanged(self.db,lambda:h.reserve_cache_hit(self.db,"b",None,DAY))
    def test_review_and_usda_costs_and_guest_review_block(self):
        db=FoodDB()
        receipt=h.food_receipt([{"label":"Rice"}],"general","guest")
        h.review_food(db,receipt,{"labels":EXPECTED,"share":False},None,"guest",DAY)
        self.assertEqual(self.used(db,MONTH),3000)
        self.assertEqual(self.used(db,"lifetime"),1)
        with patch.dict(os.environ,{"FDC_API_KEY":"test"}),patch.object(h.urllib.request,"urlopen",return_value=MagicMock()) as call:
            h.food_usda(db,"Spanish rice",DAY)
            call.assert_called_once()
        self.assertEqual(self.used(db,MONTH),3250)
        db.rows[MONTH]["used"]=h.N(h.MONTHLY_METERED_LIMIT)
        receipt2=h.food_receipt([{"label":"Rice"}],"general","guest")
        self.assert_blocked_unchanged(db,lambda:h.review_food(db,receipt2,{"labels":["Rice"],"share":False},None,"guest",DAY))
        with patch.dict(os.environ,{"FDC_API_KEY":"test"}),patch.object(h.urllib.request,"urlopen") as call:
            self.assertEqual(h.food_usda(db,"new food",DAY),[])
            call.assert_not_called()
    def test_reservation_oversized_weight_rejected(self):
        with self.assertRaises(h.Limit):h.counter_update("test",100,101)
        with self.assertRaises(h.Limit):h.spend_update(DAY,0)
        with self.assertRaises(h.Limit):h.spend_update(DAY,h.MONTHLY_METERED_LIMIT+1)
    def test_no_refund_failed_model(self):
        db=FakeDB()
        with patch.object(h,"get_clients",return_value=(db,FakeModel(stop="max_tokens"))):
            result=h.handler(guest(),None)
        self.assertEqual(result["statusCode"],503)
        key=h.SPEND_PREFIX+datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m")
        self.assertEqual(self.used(db,key),h.FOOD_WEIGHT*h.UNIT_COST_MICRO_USD)
        self.assertEqual(self.used(db,"lifetime"),h.FOOD_WEIGHT)

if __name__=="__main__":unittest.main()
