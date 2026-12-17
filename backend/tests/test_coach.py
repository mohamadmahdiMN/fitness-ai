"""Rule-coach topic answers + Gemini SSE parsing (no network)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.coach import coach_reply, parse_sse_line  # noqa: E402
from app.schemas import CoachContext  # noqa: E402


def _ctx(lang="fa"):
    return CoachContext(name="Demo", language=lang, remaining_calories=1851, today_calories=375,
                        goal_label="weight loss", goal_label_fa="کاهش وزن")


def _ask(text, lang="fa"):
    return coach_reply([{"role": "user", "content": text}], _ctx(lang))


def test_workout_question_gets_workout_answer_fa():
    ans = _ask("برای تمرین امروز چه پیشنهادی داری؟")
    assert "تمرین" in ans and "کاهش وزن" in ans
    assert "سلام Demo" not in ans  # not the generic greeting


def test_workout_question_gets_workout_answer_en():
    ans = _ask("What should I train today?", lang="en")
    assert "workout" in ans.lower()
    assert "Hi Demo" not in ans


def test_meal_questions_are_specific():
    assert "صبحانه" in _ask("برای صبحانه چه بخورم؟")
    assert "ناهار" in _ask("پیشنهاد ناهار چی داری؟")
    assert "شام" in _ask("برای شام چه پیشنهادی داری؟")
    assert "میان‌وعده" in _ask("یک میان‌وعده سالم پیشنهاد بده")


def test_sleep_and_weight_topics():
    assert "خواب" in _ask("خوابم نامنظمه، چیکار کنم؟")
    assert "کالری" in _ask("چطور وزن کم کنم؟")


def test_sse_line_parsing():
    line = 'data: {"candidates": [{"content": {"parts": [{"text": "سلام"}]}}]}'
    assert parse_sse_line(line) == "سلام"
    thought = 'data: {"candidates": [{"content": {"parts": [{"text": "x", "thought": true}]}}]}'
    assert parse_sse_line(thought) == ""
    assert parse_sse_line("data: [DONE]") == ""
    assert parse_sse_line(": keepalive") == ""
    assert parse_sse_line("data: not-json") == ""
