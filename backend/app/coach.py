"""Coach brain for the WebSocket endpoint.

Priority: (1) Gemini LLM streamed server-side when GEMINI_API_KEY is set —
real, question-specific answers; (2) deterministic rule coach below, which
answers by topic (workout, meals, sleep, hydration…) with live profile
context. The rule coach is the guaranteed offline fallback, so the chat
never goes silent.
"""
from __future__ import annotations

import json
import re

import httpx

from .config import get_settings
from .schemas import CoachContext

GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta"


def _goal(ctx: CoachContext, fa: bool) -> str:
    return (ctx.goal_label_fa if fa and ctx.goal_label_fa else ctx.goal_label) or "fitness"


def coach_reply(messages: list[dict[str, str]], ctx: CoachContext) -> str:
    """Deterministic topic-aware fallback (also the no-API-key path)."""
    last = next((m for m in reversed(messages) if m.get("role") == "user"), None)
    q = (last or {}).get("content", "")
    fa = ctx.language == "fa"
    name = ctx.name or ("دوست عزیز" if fa else "friend")
    goal = _goal(ctx, fa)
    remaining = ctx.remaining_calories
    rem_fa = f"{remaining:,} کیلوکالری" if remaining is not None else "نامشخص"
    rem_en = f"{remaining:,} kcal" if remaining is not None else "unknown"
    today_fa = f"{ctx.today_calories:,}" if ctx.today_calories is not None else "۰"
    today_en = f"{ctx.today_calories:,}" if ctx.today_calories is not None else "0"

    if re.search(r"water|آب|تشنگی", q, re.I):
        return ("برای آب‌رسانی بدن، هدف روزانه شما حدود هدف برنامه است. اگر بعد از تمرین هستید، ۲۵۰ تا ۵۰۰ میلی‌لیتر اضافه بنوشید."
                if fa else
                "For hydration, aim for your plan's daily target. If you just trained, add 250-500 ml on top.")

    if re.search(r"workout|train|exercise|gym|تمرین|ورزش|باشگاه", q, re.I):
        return (f"برای تمرین امروز با هدف «{goal}»: ۵ دقیقه گرم‌کردن، بعد سراغ بخش اصلی برنامه تمرینی‌ات برو و بین ست‌ها ۶۰ تا ۹۰ ثانیه استراحت کن. امروز حدود {rem_fa} کالری باقی‌مانده داری، پس یک وعده پروتئینی بعد از تمرین (مثل مرغ گریل با ماست) ریکاوری و عضله‌سازی‌ات را بهتر می‌کند. اگر امروز کم‌انرژی هستی، نسخه سبک‌تر (نصف ست‌ها) هم کاملاً حساب می‌شود."
                if fa else
                f"For today's workout ({goal}): warm up 5 minutes, then do the main block from your plan with 60-90s between sets. You have about {rem_en} left today, so a protein-rich meal after training (like grilled chicken with yogurt) will help recovery and muscle gain. Low-energy day? The lighter version (half the sets) still counts.")

    if re.search(r"breakfast|صبحانه", q, re.I):
        return (f"برای صبحانه می‌توانی «املت کم‌روغن با سبزی» یا «نان سبوس‌دار با پنیر و گردو» بخوری؛ هر کدام حدود ۳۰۰ تا ۴۰۰ کیلوکالری و سیرکننده‌اند، با هدف «{goal}» تو هم‌خوان و مناسب باقی‌مانده کالری امروزت ({rem_fa}) هستند."
                if fa else
                f"Good breakfast options: a light-oil omelette with herbs, or whole-grain bread with cheese and walnuts — roughly 300-400 kcal, filling, and aligned with your {goal} goal and today's remaining {rem_en}.")

    if re.search(r"lunch|ناهار", q, re.I):
        return (f"برای ناهار یک غذای ایرانی متعادل مثل «جوجه‌کباب با برنج کمتر و سالاد شیرازی» یا «خوراک لوبیا با نان سنگک» انتخاب خوبی است؛ پروتئین کافی دارد و با حدود {rem_fa} کالری باقی‌مانده امروزت جور درمی‌آید."
                if fa else
                f"For lunch, a balanced Persian plate like grilled chicken with a smaller rice portion and Shirazi salad, or bean stew with sangak bread, fits well — enough protein and within your remaining {rem_en} today.")

    if re.search(r"snack|میان.?وعده|عصرانه", q, re.I):
        return ("یک میان‌وعده زیر ۲۰۰ کیلوکالری عالی: یک سیب با مشتی پسته، یا ماست یونانی کوچک با کمی عسل. هم گرسنگی بین وعده‌ها را کنترل می‌کند هم از حد کالری روزانه‌ات رد نمی‌شوی."
                if fa else
                "A great snack under 200 kcal: an apple with a handful of pistachios, or a small Greek yogurt with a drizzle of honey. It bridges meals without blowing your daily budget.")

    if re.search(r"sleep|خواب|خستگی|بی.?خوابی", q, re.I):
        return ("خواب خوب روی اشتها و ریکاوری مستقیم اثر دارد: ۷ تا ۹ ساعت بخواب، یک ساعت قبل از خواب صفحه‌ها را کنار بگذار و کافئین بعدازظهر را حذف کن. اگر خواب‌ات نامنظم است، ساعت بیداری ثابت مهم‌ترین قدم است."
                if fa else
                "Sleep drives appetite and recovery: aim for 7-9 hours, screens off an hour before bed, and no caffeine after mid-afternoon. If your sleep is irregular, a fixed wake-up time is the single best fix.")

    if re.search(r"protein|پروتئین|dinner|شام", q, re.I):
        return (f"با توجه به {rem_fa} کالری باقی‌مانده امروز، یک شام ایرانی پرپروتئین عالی می‌تواند «خوراک مرغ گریل با ماست و خیار» یا «کوکو سبزی با ماست یونانی» باشد. هر دو حدود ۴۰۰ تا ۵۰۰ کیلوکالری و بالای ۳۰ گرم پروتئین دارند و کاملا با هدف {goal} شما هماهنگ‌اند."
                if fa else
                f"Given your remaining {rem_en} today, a great high-protein option is grilled chicken with Mast-o-Khiar or Kuku Sabzi with Greek yogurt — around 400-500 kcal with 30+ g protein, aligned with your {ctx.goal_label} goal.")

    if re.search(r"calorie|کالری|remaining|باقی", q):
        return (f"امروز {today_fa} کیلوکالری ثبت کرده‌اید و حدود {rem_fa} برای امروز دارید. اگر یک وعده سبک می‌خواهید، سالاد شیرازی با تخم‌مرغ آب‌پز انتخاب خوبی است."
                if fa else
                f"You've logged {today_en} kcal today with about {rem_en} remaining. For a light bite, a Shirazi salad with a boiled egg works well.")

    if re.search(r"motivat|انگیزه|tired|خسته|بی.?حوصله", q, re.I):
        return (f"کاملا طبیعی است که بعضی روزها انرژی کم باشد {name}. مهم همان ثبات است: حتی یک تمرین ۱۵ دقیقه‌ای هم حساب می‌شود. نفس عمیق بکشید و فقط شروع کنید."
                if fa else
                f"It's completely normal to feel low some days, {name}. Consistency matters most: even a 15-minute session counts. Take a deep breath and just start.")

    if re.search(r"weight|وزن|کاهش|لاغر|lose|fat", q, re.I):
        return (f"برای پیشرفت در «{goal}» سه چیز مهم‌تر از بقیه است: پایبندی به کالری هدف (امروز حدود {rem_fa} باقی مانده)، پروتئین کافی در هر وعده، و خواب منظم. روند هفتگی را در صفحه پیشرفت ببین؛ اگر نزدیک دو هفته ثابت ماند، از استودیوی تطبیق هوش مصنوعی استفاده کن تا کالری ایمن تنظیم شود."
                if fa else
                f"For {goal}, three things matter most: hitting your calorie target (about {rem_en} left today), enough protein at every meal, and regular sleep. Watch the weekly trend on the Progress page; if weight stalls for ~2 weeks, run the AI adaptation studio for a safe calorie adjustment.")

    return (f"سلام {name}! در مورد برنامه غذایی، تمرین امروز، یا انگیزه هر سوالی داری بپرس؛ مثلاً «برای شام چی بخورم؟» یا «امروز چه تمرینی انجام بدهم؟». حدود {rem_fa} کالری برای امروز باقی مانده و هدفت «{goal}» است."
            if fa else
            f"Hi {name}! Ask me about your meal plan, today's workout, or motivation — e.g. \"what should I eat for dinner?\" or \"what should I train today?\". You have about {rem_en} left today and your goal is {ctx.goal_label}.")


# ---------------------------------------------------------------- Gemini LLM --
def build_gemini_payload(messages: list[dict[str, str]], ctx: CoachContext) -> dict:
    fa = ctx.language == "fa"
    goal = _goal(ctx, fa)
    remaining = ctx.remaining_calories if ctx.remaining_calories is not None else "unknown"
    today = ctx.today_calories if ctx.today_calories is not None else "unknown"
    system = (
        "You are FitAI Coach, a warm, practical bilingual fitness and nutrition coach. "
        + ("Reply ONLY in Persian (فارسی), natural conversational script." if fa else "Reply ONLY in English.")
        + " Keep answers under 180 words unless a detailed plan is requested. "
        "Use the live context; never invent numbers that contradict it. "
        "Never diagnose medical conditions or prescribe medication. No emojis.\n"
        f"LIVE CONTEXT: name={ctx.name or 'client'}, goal={goal}, "
        f"today_intake_kcal={today}, remaining_kcal={remaining}"
    )
    contents = [
        {
            "role": "model" if m.get("role") == "assistant" else "user",
            "parts": [{"text": m.get("content", "")}],
        }
        for m in messages[-16:]
        if m.get("content", "").strip()
    ] or [{"role": "user", "parts": [{"text": "Hello"}]}]
    return {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": contents,
        "generationConfig": {
            "temperature": 0.7 if fa else 0.65,
            "maxOutputTokens": 1200,
        },
    }


def parse_sse_line(line: str) -> str:
    """Extract assistant text from one Gemini SSE `data:` line ('' if none)."""
    line = line.strip()
    if not line.startswith("data:"):
        return ""
    payload = line[5:].strip()
    if not payload or payload == "[DONE]":
        return ""
    try:
        data = json.loads(payload)
    except ValueError:
        return ""
    parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
    return "".join(p.get("text", "") for p in parts if not p.get("thought"))


async def stream_gemini(messages: list[dict[str, str]], ctx: CoachContext):
    """Yield Gemini text fragments. Raises on any transport/API failure —
    the caller falls back to the rule coach if nothing was yielded yet."""
    settings = get_settings()
    if not settings.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY not configured")
    url = f"{GEMINI_BASE}/models/{settings.gemini_model}:streamGenerateContent?alt=sse"
    timeout = httpx.Timeout(connect=5.0, read=20.0, write=5.0, pool=5.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        async with client.stream(
            "POST",
            url,
            json=build_gemini_payload(messages, ctx),
            headers={"x-goog-api-key": settings.gemini_api_key, "Content-Type": "application/json"},
        ) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                token = parse_sse_line(line)
                if token:
                    yield token
