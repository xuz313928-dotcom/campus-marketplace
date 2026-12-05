"""Isolated fixtures, never inserted into business databases."""
import importlib.util, json, unittest
from pathlib import Path
import numpy as np
import pandas as pd

spec=importlib.util.spec_from_file_location("reputation",Path(__file__).resolve().parents[1]/"train-reputation-transfer.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

def order(seller,purchase,available,stars):
    return {"sellerId":seller,"order_purchase_timestamp":pd.Timestamp(purchase),"available":pd.Timestamp(available),"review_score":stars}

class ReputationTransferTest(unittest.TestCase):
    def test_multiple_buyer_reviews_for_an_order_are_excluded_not_arbitrarily_selected(self):
        orders=pd.DataFrame([{"order_id":"a","order_status":"delivered","order_purchase_timestamp":"2020-01-01","order_delivered_customer_date":"2020-01-03","order_estimated_delivery_date":"2020-01-04"}])
        items=pd.DataFrame([{"order_id":"a","order_item_id":1,"seller_id":"seller","price":2,"freight_value":1}])
        reviews=pd.DataFrame([{"order_id":"a","review_score":1,"review_answer_timestamp":"2020-01-04"},{"order_id":"a","review_score":5,"review_answer_timestamp":"2020-01-05"}])
        accepted,counts=m.prepare(orders,items,reviews)
        self.assertTrue(accepted.empty);self.assertEqual(counts["ambiguousOrMissingReview"],1)
    def test_review_label_is_not_available_until_delivery_and_answer_both_exist(self):
        orders=pd.DataFrame([{"order_id":"a","order_status":"delivered","order_purchase_timestamp":"2020-01-01","order_delivered_customer_date":"2020-01-05","order_estimated_delivery_date":"2020-01-04"}])
        items=pd.DataFrame([{"order_id":"a","order_item_id":1,"seller_id":"seller","price":2,"freight_value":1}])
        reviews=pd.DataFrame([{"order_id":"a","review_score":1,"review_answer_timestamp":"2020-01-03"}])
        accepted,_=m.prepare(orders,items,reviews)
        self.assertEqual(accepted.iloc[0]["available"],pd.Timestamp("2020-01-05"))
        self.assertEqual(accepted.iloc[0]["label"],1)
    def test_future_and_equal_time_reviews_cannot_leak(self):
        x=m.history_features(pd.DataFrame([order("a","2020-01-01","2020-01-03",1),order("a","2020-01-03","2020-01-05",5),order("a","2020-01-04","2020-01-06",4)]))
        self.assertEqual(x[0,0],0);self.assertEqual(x[1,0],0);self.assertEqual(x[2,0],1)
        self.assertAlmostEqual(float(x[2,1]),2/3,places=6)
    def test_history_never_crosses_sellers(self):
        x=m.history_features(pd.DataFrame([order("a","2020-01-01","2020-01-02",1),order("b","2020-01-03","2020-01-04",5)]))
        self.assertEqual(x[1,0],0)
    def test_recent_window_releases_by_known_time(self):
        x=m.history_features(pd.DataFrame([order("a","2020-01-01","2020-01-02",1),order("a","2020-02-03","2020-02-04",5)]))
        self.assertEqual(x[1,0],1);self.assertEqual(x[1,3],0);self.assertEqual(x[1,4],.5)
    def test_frozen_artifact_is_rejected_by_actual_production_metrics(self):
        b=json.loads((m.ROOT/"backend/src/main/resources/models/reputation-feedback-v1.json").read_text())
        self.assertFalse(b["enabled"]);self.assertFalse(m.campus_deployment_gate(b["report"]["metrics"])["passed"])
        self.assertGreater(b["report"]["metrics"]["test"]["student"]["falsePositiveRate"],.2)
        self.assertEqual(b["summary"]["campusIndependentLabelsAdded"],0)
    def test_exported_student_matches_frozen_predictions(self):
        b=json.loads((m.ROOT/"backend/src/main/resources/models/reputation-feedback-v1.json").read_text())
        rows=b["conformance"]
        actual=m.source.predict_student(b["student"],np.asarray([r["features"] for r in rows]))
        np.testing.assert_allclose(actual,[r["prediction"] for r in rows],rtol=0,atol=1e-12)
    def test_perfect_external_feedback_does_not_become_campus_ground_truth(self):
        perfect={"student":{"precision":1.,"recall":1.,"f1":1.,"falsePositiveRate":0.}}
        gate=m.campus_deployment_gate({"validation":perfect,"test":perfect})
        self.assertFalse(gate["passed"])
        self.assertIn("NO_INDEPENDENT_CAMPUS_VALIDATION",gate["failedChecks"])

if __name__=="__main__":unittest.main()
