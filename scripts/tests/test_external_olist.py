"""Isolated fixtures verify causal features and model serialization; no business writes."""
import importlib.util
import json
from pathlib import Path
import sys
import unittest

import numpy as np
import pandas as pd

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("external_olist", Path(__file__).resolve().parents[1] / "train-external-olist.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def prepared_order(index, purchase, delivered, estimate, seller="seller-a"):
    return {"order_id": str(index), "sellerId": seller, "orderValue": 10., "freightValue": 2., "itemCount": 1,
            "order_purchase_timestamp": pd.Timestamp(purchase), "order_delivered_customer_date": pd.Timestamp(delivered),
            "order_estimated_delivery_date": pd.Timestamp(estimate),
            "label": int(pd.Timestamp(delivered) > pd.Timestamp(estimate))}


class ExternalOlistTest(unittest.TestCase):
    def test_order_filters_and_observed_labels_reconcile(self):
        orders = pd.DataFrame([
            {"order_id": "a", "order_status": "delivered", "order_purchase_timestamp": "2020-01-01", "order_delivered_customer_date": "2020-01-03", "order_estimated_delivery_date": "2020-01-02"},
            {"order_id": "b", "order_status": "delivered", "order_purchase_timestamp": "2020-01-01", "order_delivered_customer_date": "2020-01-02", "order_estimated_delivery_date": "2020-01-03"},
            {"order_id": "c", "order_status": "canceled", "order_purchase_timestamp": "2020-01-01", "order_delivered_customer_date": None, "order_estimated_delivery_date": "2020-01-03"},
            {"order_id": "d", "order_status": "delivered", "order_purchase_timestamp": "2020-01-01", "order_delivered_customer_date": "invalid", "order_estimated_delivery_date": "2020-01-03"},
        ])
        items = pd.DataFrame([
            {"order_id": order, "order_item_id": item, "seller_id": seller, "price": 10, "freight_value": 2}
            for order, item, seller in [("a", 1, "one"), ("b", 1, "one"), ("b", 2, "two"), ("c", 1, "one"), ("d", 1, "one")]
        ])
        eligible, dropped = module.prepare_orders(orders, items)
        self.assertEqual(eligible["order_id"].tolist(), ["a"])
        self.assertEqual(eligible["label"].tolist(), [1])
        self.assertEqual(dropped["notSingleSeller"], 1)
        self.assertEqual(dropped["notDelivered"], 1)
        self.assertEqual(dropped["missingOrInvalidTimes"], 1)
        self.assertEqual(len(eligible) + sum(dropped.values()), len(orders))

    def test_equal_delivery_time_is_not_available_to_current_order(self):
        orders = pd.DataFrame([
            prepared_order(0, "2020-01-01", "2020-01-03", "2020-01-02"),
            prepared_order(1, "2020-01-02", "2020-01-04", "2020-01-05"),
            prepared_order(2, "2020-01-03", "2020-01-05", "2020-01-06"),
            prepared_order(3, "2020-01-03 00:00:01", "2020-01-06", "2020-01-07"),
        ])
        x = module.causal_features(orders)
        count = module.FEATURES.index("sellerCompletedCount")
        rate = module.FEATURES.index("sellerLateRate")
        self.assertEqual(x[:, count].tolist(), [0, 0, 0, 1])
        self.assertAlmostEqual(x[3, rate], 2 / 3)

    def test_current_and_future_outcomes_cannot_change_current_features(self):
        orders = pd.DataFrame([
            prepared_order(0, "2020-01-01", "2020-01-02", "2020-01-03"),
            prepared_order(1, "2020-01-04", "2020-01-06", "2020-01-07"),
            prepared_order(2, "2020-01-05", "2020-01-08", "2020-01-09"),
        ])
        original = module.causal_features(orders)
        orders.loc[1, "order_delivered_customer_date"] = pd.Timestamp("2020-02-01")
        orders.loc[1, "label"] = 1
        orders.loc[2, "order_delivered_customer_date"] = pd.Timestamp("2020-03-01")
        orders.loc[2, "label"] = 1
        np.testing.assert_array_equal(module.causal_features(orders), original)

    def test_temporal_split_discards_unavailable_labels_and_keeps_equal_times_together(self):
        rows = []
        start = pd.Timestamp("2020-01-01")
        for index in range(250):
            purchase = start + pd.Timedelta(days=index)
            duration = 2 if index % 2 == 0 else 8
            rows.append(prepared_order(index, purchase, purchase + pd.Timedelta(days=duration), purchase + pd.Timedelta(days=5)))
        orders = pd.DataFrame(rows)
        parts, summary, dropped = module.temporal_splits(orders)
        validation_start = pd.Timestamp(summary["validation"]["start"])
        test_start = pd.Timestamp(summary["test"]["start"])
        self.assertTrue((orders.loc[parts["train"], "order_delivered_customer_date"] < validation_start).all())
        self.assertTrue((orders.loc[parts["validation"], "order_delivered_customer_date"] < test_start).all())
        self.assertGreater(dropped["trainLabelsNotAvailableBeforeValidation"], 0)
        self.assertGreater(dropped["validationLabelsNotAvailableBeforeTest"], 0)
        self.assertEqual(sum(len(x) for x in parts.values()) + sum(dropped.values()), len(orders))
        # A timestamp on a boundary is assigned wholly to the later purchase period.
        orders.loc[149, "order_purchase_timestamp"] = orders.loc[150, "order_purchase_timestamp"]
        parts, summary, _ = module.temporal_splits(orders)
        self.assertNotIn(149, parts["train"])
        self.assertEqual(orders.loc[149, "order_purchase_timestamp"], pd.Timestamp(summary["validation"]["start"]))

    def test_serialized_student_matches_sklearn_float32_traversal(self):
        from sklearn.tree import DecisionTreeRegressor
        random = np.random.default_rng(23)
        x = random.normal(size=(200, len(module.FEATURES)))
        targets = 1 / (1 + np.exp(-x[:, 0]))
        student = DecisionTreeRegressor(max_depth=4, min_samples_leaf=8, random_state=23).fit(x, targets)
        model = module.serialize_student(student, .3)
        json.dumps(model, allow_nan=False)
        np.testing.assert_allclose(module.predict_student(model, x), student.predict(x), rtol=0, atol=1e-12)
        # Also test exact sklearn split positions, where float32 conversion matters.
        edge = x[:1].copy()
        edge[0, model["nodes"][0]["featureIndex"]] = model["nodes"][0]["threshold"]
        np.testing.assert_allclose(module.predict_student(model, edge), student.predict(edge), rtol=0, atol=1e-12)

    def test_metrics_have_actual_counts_and_probability_error(self):
        y, p = np.asarray([1, 1, 0, 0]), np.asarray([.9, .4, .8, .1])
        result = module.metrics(y, p, .5)
        self.assertEqual([result[k] for k in ["tp", "fp", "tn", "fn"]], [1, 1, 1, 1])
        self.assertEqual(result["f1"], .5)
        self.assertAlmostEqual(result["brier"], (.01 + .36 + .64 + .01) / 4)

    def test_duplicate_order_items_are_rejected(self):
        items = pd.DataFrame([{"order_id": "a", "order_item_id": 1, "seller_id": "one", "price": 1, "freight_value": 1}] * 2)
        orders = pd.DataFrame([{"order_id": "a"}])
        with self.assertRaisesRegex(ValueError, "Duplicate original order-item"):
            module.prepare_orders(orders, items)


if __name__ == "__main__":
    unittest.main()
