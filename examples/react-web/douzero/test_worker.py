"""Run after prepare.py with the same interpreter used by the server."""

from contextlib import redirect_stdout
from io import StringIO
import json
import unittest
from unittest.mock import patch

import torch

import worker
from prepare import verify


# One deal seen from three successive seats. Golden scores were obtained with
# kwai/DouZero 718a5c9 get_obs() and the original WP evaluation networks.
HISTORY = [
    [3] * 4, [], [], [4], [5], [6], [], [], [7],
    [8], [], [9], [10], [11], [], [12], [13],
]
CASES = [
    (
        "landlord",
        [4, 5, 7, 8, 8, 10, 11, 12, 12, 13, 14, 15, 15],
        [[12], [13], [14], [15], []],
        [-1.0052488, -1.0026504, -1.0094868, -1.0104134, -1.0053654],
    ),
    (
        "landlord_down",
        [7, 8, 9, 9, 9, 10, 10, 11, 12, 13, 13, 13, 14, 14, 17],
        [[13], [14], [17], []],
        [0.94086015, 0.9407348, 0.9071611, 0.9451848],
    ),
    (
        "landlord_up",
        [4, 4, 5, 5, 6, 6, 6, 7, 11, 12, 14, 15, 15, 16],
        [[14], [15], [16], []],
        [0.67347485, 0.47150868, 0.20214529, 0.82889265],
    ),
]


class WorkerTests(unittest.TestCase):
    def test_original_model_scores(self):
        torch.set_num_threads(1)
        for turn, (role, hand, legal, expected) in enumerate(CASES, 15):
            with self.subTest(role=role):
                state, seq = worker.features(role, hand, HISTORY[:turn])
                moves = torch.tensor([worker.encode(m) for m in legal], dtype=torch.float32)
                scores = worker.DouZero(role)(state, seq, moves)
                torch.testing.assert_close(scores, torch.tensor(expected), rtol=1e-5, atol=1e-6)

    def test_worker_recovers_from_errors_in_order(self):
        inputs = ["bad json", '{"role":"landlord"}']
        for turn, (role, hand, legal, _) in enumerate(CASES, 15):
            inputs.append(json.dumps(dict(
                role=role, hand=hand, bottom=[3, 4, 5], history=HISTORY[:turn],
                legalActions=legal,
            )))
        output = StringIO()
        with patch("sys.stdin", StringIO("\n".join(inputs))), redirect_stdout(output):
            worker.serve()
        results = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertIn("error", results[0])
        self.assertIn("error", results[1])
        self.assertEqual(results[2:], [{"index": 1}, {"index": 3}, {"index": 3}])

    def test_rejects_unverified_model(self):
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            verify("landlord", b"tampered")

    def test_rejects_incomplete_history_and_invalid_cards(self):
        with self.assertRaisesRegex(ValueError, "history"):
            worker.features("landlord", CASES[0][1], [])
        with self.assertRaisesRegex(ValueError, "deck"):
            worker.features("landlord", [3] * 20, [])
        with self.assertRaisesRegex(ValueError, "not in hand"):
            worker.choose({}, dict(
                role="landlord", hand=CASES[0][1], history=HISTORY[:15],
                legalActions=[[16]],
            ))


if __name__ == "__main__":
    unittest.main()
