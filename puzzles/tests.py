import json
from unittest.mock import patch
from urllib.error import URLError

from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse

from .checker import check_moves
from .lichess import download_puzzle, read_puzzle, readable_theme

LICHESS_RESPONSE = {
    "game": {"id": "goGjWEgd"},
    "puzzle": {
        "id": "aRsBu",
        "rating": 1723,
        "solution": ["g3e4", "f2f3", "e4d2"],
        "themes": ["discoveredCheck", "mateIn2"],
        "fen": "8/1Qp2p1k/3p2pp/8/3P1PNb/2P3nP/PP3KP1/4r3 b - - 1 1",
        "lastMove": "g1f2",
        "initialPly": 68,
    },
}

PUZZLE = read_puzzle(LICHESS_RESPONSE)

TWO_WAYS_TO_MATE = {
    "id": "mate1",
    "fen": "k7/8/1K6/8/8/8/8/6RR w - - 0 1",
    "solution": ["g1g8"],
}


class CheckMovesTests(TestCase):
    def test_right_first_move_gets_the_opponent_reply(self):
        self.assertEqual(check_moves(PUZZLE, ["g3e4"]), {"result": "correct", "reply": "f2f3"})

    def test_wrong_move(self):
        self.assertEqual(check_moves(PUZZLE, ["h4g5"]), {"result": "wrong"})

    def test_illegal_move(self):
        self.assertEqual(check_moves(PUZZLE, ["a1a8"]), {"result": "wrong"})

    def test_nonsense_move(self):
        self.assertEqual(check_moves(PUZZLE, ["hello"]), {"result": "wrong"})

    def test_whole_solution_is_solved(self):
        self.assertEqual(check_moves(PUZZLE, ["g3e4", "f2f3", "e4d2"]), {"result": "solved"})

    def test_wrong_last_move(self):
        self.assertEqual(check_moves(PUZZLE, ["g3e4", "f2f3", "e4g5"]), {"result": "wrong"})

    def test_any_checkmate_counts(self):
        self.assertEqual(check_moves(TWO_WAYS_TO_MATE, ["h1h8"]), {"result": "solved"})

    def test_too_many_moves(self):
        self.assertEqual(check_moves(TWO_WAYS_TO_MATE, ["g1g8", "a8a7", "h1h7"]), {"result": "wrong"})


class LichessTests(TestCase):
    def test_read_puzzle(self):
        self.assertEqual(PUZZLE["id"], "aRsBu")
        self.assertEqual(PUZZLE["last_move"], "g1f2")
        self.assertEqual(PUZZLE["themes"], ["Discovered check", "Mate in 2"])
        self.assertEqual(PUZZLE["lichess_url"], "https://lichess.org/training/aRsBu")

    def test_readable_theme(self):
        self.assertEqual(readable_theme("short"), "Short")
        self.assertEqual(readable_theme("backRankMate"), "Back rank mate")

    def test_lichess_down_gives_no_puzzle(self):
        with patch("puzzles.lichess.urlopen", side_effect=URLError("down")):
            self.assertIsNone(download_puzzle("daily"))


@patch("puzzles.views.get_puzzle", return_value=PUZZLE)
@patch("puzzles.views.get_daily_puzzle", return_value=PUZZLE)
class PuzzleViewTests(TestCase):
    def setUp(self):
        cache.clear()

    def check(self, body):
        return self.client.post(reverse("check_puzzle"), json.dumps(body), content_type="application/json")

    def test_page_shows_puzzle_without_solution(self, *mocks):
        response = self.client.get(reverse("daily_puzzle"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, PUZZLE["fen"])
        self.assertNotContains(response, "solution")
        self.assertNotContains(response, "e4d2")

    def test_page_when_lichess_is_down(self, daily_mock, *mocks):
        daily_mock.return_value = None
        response = self.client.get(reverse("daily_puzzle"))
        self.assertContains(response, "could not load today's puzzle")

    def test_check_right_move(self, *mocks):
        response = self.check({"puzzle_id": "aRsBu", "moves": ["g3e4"]})
        self.assertEqual(response.json(), {"result": "correct", "reply": "f2f3"})

    def test_check_wrong_move(self, *mocks):
        response = self.check({"puzzle_id": "aRsBu", "moves": ["h4g5"]})
        self.assertEqual(response.json(), {"result": "wrong"})

    def test_cannot_ask_for_next_move_without_playing(self, *mocks):
        self.assertEqual(self.check({"puzzle_id": "aRsBu", "moves": []}).status_code, 400)
        self.assertEqual(self.check({"puzzle_id": "aRsBu", "moves": ["g3e4", "f2f3"]}).status_code, 400)

    def test_bad_requests(self, *mocks):
        self.assertEqual(self.check({"moves": ["g3e4"]}).status_code, 400)
        self.assertEqual(self.check({"puzzle_id": "aRsBu", "moves": "g3e4"}).status_code, 400)
        self.assertEqual(self.check({"puzzle_id": "aRsBu", "moves": [1]}).status_code, 400)
        bad_json = self.client.post(reverse("check_puzzle"), "{", content_type="application/json")
        self.assertEqual(bad_json.status_code, 400)

    def test_unknown_puzzle(self, daily_mock, puzzle_mock):
        puzzle_mock.return_value = None
        self.assertEqual(self.check({"puzzle_id": "nope", "moves": ["g3e4"]}).status_code, 503)

    def test_get_is_not_allowed(self, *mocks):
        self.assertEqual(self.client.get(reverse("check_puzzle")).status_code, 405)
