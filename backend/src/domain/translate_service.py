import os
import re
from typing import Any

try:
    import boto3
    from botocore.exceptions import BotoCoreError, ClientError
except ImportError:
    boto3 = None
    BotoCoreError = Exception
    ClientError = Exception

DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")

# Phrase and token glossary for offline/SCP-blocked fallback when Amazon Translate is unavailable.
HINDI_PHRASE_MAP = [
    ("कनॉट प्लेस", "Connaught Place"),
    ("इंडिया गेट", "India Gate"),
    ("कश्मीरी गेट", "Kashmiri Gate"),
    ("आनंद विहार", "Anand Vihar"),
    ("सराय काले खां", "Sarai Kale Khan"),
    ("नई दिल्ली रेलवे स्टेशन", "New Delhi Railway Station"),
    ("पुरानी दिल्ली", "Old Delhi"),
    ("हज़रत निज़ामुद्दीन", "Hazrat Nizamuddin"),
    ("हजरत निजामुद्दीन", "Hazrat Nizamuddin"),
    ("अखिल भारतीय आयुर्विज्ञान संस्थान", "AIIMS"),
    ("एम्स", "AIIMS"),
    ("लाजपत नगर", "Lajpat Nagar"),
    ("रोहिणी", "Rohini"),
    ("द्वारका", "Dwarka"),
    ("नोएडा", "Noida"),
    ("गुरुग्राम", "Gurugram"),
    ("बुजुर्ग व्यक्ति", "elderly person"),
    ("बुजुर्ग महिला", "elderly woman"),
    ("बुजुर्ग आदमी", "elderly man"),
    ("बुजुर्ग", "elderly person"),
    ("छोटा बच्चा", "small child"),
    ("बच्चा", "child"),
    ("नवजात", "newborn"),
    ("बेहोश पड़ा है", "lying unconscious"),
    ("बेहोश पड़ी है", "lying unconscious"),
    ("बेहोश है", "is unconscious"),
    ("बेहोश", "unconscious"),
    ("हाइपोथर्मिया", "hypothermia"),
    ("हिल नहीं पा रहा", "unable to move (immobile)"),
    ("चल नहीं पा रहा", "unable to walk (immobile)"),
    ("कांप रहा है", "is shivering"),
    ("कांप रही है", "is shivering"),
    ("कांपते हुए", "shivering"),
    ("कांप", "shivering"),
    ("ठंड में", "in the cold"),
    ("ठंड से", "from severe cold"),
    ("ठंड", "cold"),
    ("सर्द हवा", "cold wave"),
    ("कड़ाके की ठंड", "severe cold"),
    ("कंबल नहीं है", "has no blanket"),
    ("कंबल की जरूरत", "needs a blanket"),
    ("कंबल", "blanket"),
    ("फुटपाथ पर", "on the footpath"),
    ("फुटपाथ", "footpath"),
    ("सड़क किनारे", "on the roadside"),
    ("मेट्रो स्टेशन के बाहर", "outside the metro station"),
    ("गेट नंबर", "Gate Number"),
    ("के पास", "near"),
    ("के बाहर", "outside"),
    ("घायल कुत्ता", "injured dog"),
    ("कुत्ते का बच्चा", "puppy"),
    ("पिल्ला", "puppy"),
    ("कुत्ता", "dog"),
    ("बिल्ली", "cat"),
    ("गाय", "cow"),
    ("बछड़ा", "calf"),
    ("जानवर", "animal"),
    ("घायल", "injured"),
    ("खून बह रहा है", "is bleeding"),
    ("पैर में चोट", "leg injury"),
    ("मदद चाहिए", "needs urgent help"),
    ("तुरंत मदद", "immediate rescue needed"),
    ("मदद", "help"),
    ("कृपया", "please"),
    ("रात से", "since last night"),
    ("सुबह से", "since morning"),
    ("पड़ा है", "is lying"),
    ("बैठा है", "is sitting"),
    ("है", ""),
    ("हैं", ""),
    ("एक", "a"),
    ("और", "and"),
    ("बहुत", "very"),
    ("यहाँ", "here"),
    ("वहाँ", "there"),
]


def contains_devanagari(text: str) -> bool:
    return bool(DEVANAGARI_RE.search(text or ""))


def fallback_translate_hi_to_en(text: str) -> str:
    translated = text
    for hi, en in HINDI_PHRASE_MAP:
        if hi in translated:
            translated = translated.replace(hi, f" {en} ")
    cleaned = re.sub(r"\s+", " ", translated).strip()
    # Remove lingering isolated Devanagari punctuation
    cleaned = cleaned.replace("।", ".").strip()
    return cleaned if cleaned else text


def translate_description(text: str, language_hint: str = "auto") -> dict[str, Any]:
    """Translate non-English descriptions to English using Amazon Translate with safe fallback."""
    original = (text or "").strip()
    if not original:
        return {
            "originalText": "",
            "translatedText": "",
            "detectedLanguage": "en",
            "translationSource": "none",
        }

    is_non_english = contains_devanagari(original) or (
        language_hint not in ("", "en", "auto")
    )
    if not is_non_english and all(ord(c) < 128 for c in original):
        return {
            "originalText": original,
            "translatedText": original,
            "detectedLanguage": "en",
            "translationSource": "original-en",
        }

    source_lang = "hi" if contains_devanagari(original) else (language_hint or "auto")
    region = os.environ.get("TRANSLATE_REGION") or os.environ.get("AWS_REGION") or "ap-southeast-2"
    try:
        client = boto3.client("translate", region_name=region)
        res = client.translate_text(
            Text=original,
            SourceLanguageCode=source_lang,
            TargetLanguageCode="en",
        )
        return {
            "originalText": original,
            "translatedText": res["TranslatedText"],
            "detectedLanguage": res.get("SourceLanguageCode", source_lang),
            "translationSource": "amazon-translate",
        }
    except (ClientError, BotoCoreError, Exception) as exc:
        # Handle SCP AccessDeniedException or offline local testing transparently
        err_code = getattr(exc, "response", {}).get("Error", {}).get("Code", type(exc).__name__)
        fallback = fallback_translate_hi_to_en(original)
        return {
            "originalText": original,
            "translatedText": fallback,
            "detectedLanguage": "hi" if contains_devanagari(original) else source_lang,
            "translationSource": f"fallback-glossary ({err_code})",
        }
