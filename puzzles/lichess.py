import json
import logging
import re
from urllib.error import URLError
from urllib.request import Request, urlopen

from django.core.cache import cache

logger = logging.getLogger(__name__)

LICHESS_PUZZLE_API = "https://lichess.org/api/puzzle/"
ONE_HOUR = 60 * 60
ONE_DAY = 24 * ONE_HOUR


def get_daily_puzzle():
    puzzle = cache.get("lichess_daily_puzzle")
    if puzzle is None:
        puzzle = download_puzzle("daily")
        if puzzle:
            cache.set("lichess_daily_puzzle", puzzle, ONE_HOUR)
            cache.set(puzzle_cache_key(puzzle["id"]), puzzle, ONE_DAY)
    return puzzle


def get_puzzle(puzzle_id):
    if not re.fullmatch(r"[A-Za-z0-9]{1,10}", puzzle_id):
        return None

    puzzle = cache.get(puzzle_cache_key(puzzle_id))
    if puzzle is None:
        puzzle = download_puzzle(puzzle_id)
        if puzzle:
            cache.set(puzzle_cache_key(puzzle_id), puzzle, ONE_DAY)
    return puzzle


def puzzle_cache_key(puzzle_id):
    return f"lichess_puzzle:{puzzle_id}"


def download_puzzle(path):
    request = Request(
        LICHESS_PUZZLE_API + path,
        headers={"Accept": "application/json", "User-Agent": "ChessClubIIIT"},
    )
    try:
        with urlopen(request, timeout=5) as response:
            return read_puzzle(json.load(response))
    except (URLError, OSError, ValueError, KeyError, TypeError) as error:
        logger.warning("Could not load Lichess puzzle %r: %s", path, error)
        return None


def read_puzzle(data):
    puzzle = data["puzzle"]
    return {
        "id": puzzle["id"],
        "fen": puzzle["fen"],
        "last_move": puzzle["lastMove"],
        "solution": puzzle["solution"],
        "rating": puzzle["rating"],
        "themes": [readable_theme(theme) for theme in puzzle["themes"]],
        "lichess_url": f"https://lichess.org/training/{puzzle['id']}",
    }


def readable_theme(theme):
    return re.sub(r"(?<=[a-z])(?=[A-Z0-9])", " ", theme).capitalize()
