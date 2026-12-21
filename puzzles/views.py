import json

from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.http import require_POST

from .checker import check_moves
from .lichess import get_daily_puzzle, get_puzzle


def daily_puzzle(request):
    puzzle = get_daily_puzzle()
    return render(request, "puzzle.html", {"puzzle": without_solution(puzzle)})


@require_POST
def check_puzzle(request):
    try:
        body = json.loads(request.body)
        puzzle_id = body["puzzle_id"]
        moves = body["moves"]
    except (ValueError, KeyError, TypeError):
        return JsonResponse({"error": "Invalid request."}, status=400)

    if not isinstance(puzzle_id, str) or not isinstance(moves, list):
        return JsonResponse({"error": "Invalid request."}, status=400)
    if not all(isinstance(move, str) for move in moves):
        return JsonResponse({"error": "Invalid request."}, status=400)

    player_moved_last = len(moves) % 2 == 1
    if not player_moved_last:
        return JsonResponse({"error": "Send the moves up to your latest move."}, status=400)

    puzzle = get_puzzle(puzzle_id)
    if puzzle is None:
        return JsonResponse({"error": "This puzzle is not available right now."}, status=503)

    return JsonResponse(check_moves(puzzle, moves))


def without_solution(puzzle):
    if puzzle is None:
        return None
    return {key: value for key, value in puzzle.items() if key != "solution"}
