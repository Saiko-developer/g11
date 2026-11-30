"""Exercise exact transcript splitting and the companion with an offline renderer fixture."""

import hashlib
import importlib.util
import json
from pathlib import Path
import re
import sys
import tempfile
import types
import unittest
from unittest.mock import patch
import wave

spec = importlib.util.spec_from_file_location("companion", Path(__file__).with_name("voxcpm2-companion.py"))
companion = importlib.util.module_from_spec(spec)
spec.loader.exec_module(companion)
MANIFEST = json.loads(Path(sys.argv.pop(1)).read_text(encoding="utf-8"))


class FakeExchange:
    def __init__(self):
        self.events = []

    def request(self, action=None, **kwargs):
        self.events.append((action, kwargs))
        return {"state": "pending"}


class CompanionTest(unittest.TestCase):
    def test_failed_upload_reuses_joined_wav_for_the_same_job(self):
        class TimedOutExchange(FakeExchange):
            def request(self, action=None, **kwargs):
                super().request(action, **kwargs)
                if "wav" in kwargs:
                    raise RuntimeError("The write operation timed out")

        def render(_args, _kit, _text, path, _beat):
            with wave.open(str(path), "wb") as wav:
                wav.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
                wav.writeframes(b"\x10\x00" * 48)

        args = types.SimpleNamespace(timeout=600, timesteps=6)
        text = "V3 ကို ကြည့်ပါ။"
        job = {"id": "job", "token": "old-lease", "text": text,
               "sha256": hashlib.sha256(text.encode()).hexdigest()}
        with tempfile.TemporaryDirectory() as tmp:
            kit = Path(tmp)
            exchange = TimedOutExchange()
            with patch.object(companion, "render_part", side_effect=render):
                self.assertFalse(companion.process_job(args, kit, exchange, job))
            self.assertEqual(exchange.events[-1][1]["reason"], "upload")
            [recovery] = (kit / "upload-recovery").glob("*.wav")
            self.assertEqual(recovery.stat().st_mode & 0o777, 0o600)
            saved = recovery.read_bytes()

            exchange = FakeExchange()
            retry = {**job, "token": "new-lease"}
            with patch.object(companion, "render_part") as renderer:
                self.assertTrue(companion.process_job(args, kit, exchange, retry))
                renderer.assert_not_called()
            self.assertEqual(exchange.events, [(None, {"wav": saved, "job": retry})])
            self.assertFalse(recovery.exists())

    def test_upload_uses_longer_timeout_and_retries_same_wav(self):
        exchange = companion.Exchange("https://example.org", "token")
        response = types.SimpleNamespace()
        response_manager = unittest.mock.MagicMock()
        response_manager.__enter__.return_value = response
        response.read = lambda _size: b'{"state":"pending"}'
        job = {"id": "job", "token": "lease"}
        error = TimeoutError("The write operation timed out")
        with patch.object(exchange.client, "open", side_effect=[error, response_manager, response_manager]) as open_request:
            with patch.object(companion.time, "sleep"):
                self.assertEqual(exchange.request(wav=b"wav", job=job), {"state": "pending"})
                exchange.request("heartbeat", job=job)
        calls = open_request.call_args_list
        self.assertEqual([call.kwargs["timeout"] for call in calls], [150, 150, 25])
        self.assertEqual([call.args[0].data for call in calls[:2]], [b"wav", b"wav"])

    def test_mixed_grammar_notation_and_unicode(self):
        examples = {
            "ကဲ V1၊ V2 နဲ့ V3 ကို ကြည့်ပါ။": (
                "ကဲ Verb Form One၊ Verb Form Two နဲ့ Verb Form Three ကို ကြည့်ပါ။"
            ),
            "V-ing နဲ့ Ving ကို သုံးပါ။ (Combine sentences)": (
                "Verb plus I N G နဲ့ Verb plus I N G ကို သုံးပါ။ Combine sentences"
            ),
            "ဝါကျဖွဲ့စည်းပုံ — S + V + O။ V1/V2/V3 ကို ခွဲပါ။": (
                "ဝါကျဖွဲ့စည်းပုံ — Subject plus Verb plus Object။ "
                "Verb Form One, Verb Form Two, and Verb Form Three ကို ခွဲပါ။"
            ),
            "V1/V2 → V3; V1-V2-V3.": (
                "Verb Form One or Verb Form Two changes to Verb Form Three; "
                "Verb Form One, Verb Form Two, and Verb Form Three."
            ),
            "အခု(V3)ကို ကြည့်ပါ။ (ပုံစံကို သတိထားပါ။)": (
                "အခု Verb Form Three ကို ကြည့်ပါ။ ပုံစံကို သတိထားပါ။"
            ),
            "အခု (V1/V2) ကို ရွေးပါ။": (
                "အခု Verb Form One or Verb Form Two ကို ရွေးပါ။"
            ),
            "လူတစ်ဦး (တစ်ခါတစ်ရံ တိရစ္ဆာန် (သို့) အရာဝတ္ထု) ရဲ့": (
                "လူတစ်ဦး (တစ်ခါတစ်ရံ တိရစ္ဆာန် (သို့) အရာဝတ္ထု) ရဲ့"
            ),
        }
        for original, expected in examples.items():
            with self.subTest(original=original):
                self.assertEqual(companion.normalize_for_voxcpm2(original), expected)
                self.assertEqual(companion.normalize_for_voxcpm2(expected), expected)

    def test_literal_examples_and_meaningful_symbols_are_preserved(self):
        protected = (
            '"She called it V1/V2." “I like (V3).” “V1\nV2” ‘It isn’t V-ing.’ '
            "'This isn't V3.' https://example.org/V1/V2 example.org/V3 "
            "V3@example.com `V1/V2` /models/V3 V2.0 B-V3 V10 (v3) "
            "(V1/V2)/2, 3 × (V3 + 2) = 15, f(V3). "
            "Physics formula: S + V + O. (x + y) / 2 = 4."
        )
        original = f"{protected}\nV3."
        expected = f"{protected}\nVerb Form Three."
        self.assertEqual(companion.normalize_for_voxcpm2(original), expected)
        self.assertEqual(companion.normalize_for_voxcpm2(expected), expected)

    def test_normalization_follows_checksum_and_precedes_splitting(self):
        text = "V3 " * 130
        rendered = []
        exchange = FakeExchange()
        args = types.SimpleNamespace(timeout=600, timesteps=6)
        job = {"id": "job", "token": "lease", "text": text,
               "sha256": hashlib.sha256(text.encode()).hexdigest()}

        def render(_args, _kit, part, path, _beat):
            rendered.append(part)
            with wave.open(str(path), "wb") as wav:
                wav.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
                wav.writeframes(b"\x10\x00" * 48)

        with patch.object(companion, "render_part", side_effect=render):
            self.assertTrue(companion.process_job(args, Path("/unused"), exchange, job))
        self.assertEqual("".join(rendered), ("Verb Form Three " * 130).strip())
        self.assertLess(len(job["text"].encode()), companion.PART_BYTES)
        self.assertGreater(len(rendered), 1)
        self.assertTrue(all(len(part.encode()) <= companion.PART_BYTES for part in rendered))
        self.assertEqual(job["text"], text)
        self.assertEqual(job["sha256"], hashlib.sha256(text.encode()).hexdigest())

    def test_three_existing_scripts_and_wav_join(self):
        for clip in MANIFEST["clips"]:
            with self.subTest(clip=clip["id"]):
                exchange = FakeExchange()
                rendered = []

                def render(_args, _kit, transcript, path, beat):
                    rendered.append(transcript)
                    beat()
                    with wave.open(str(path), "wb") as wav:
                        wav.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
                        wav.writeframes(b"\x10\x00" * 48)

                job = {"id": "job", "token": "lease", "text": clip["text"], "sha256": clip["sha256"]}
                args = types.SimpleNamespace(timeout=600, timesteps=6)
                with patch.object(companion, "render_part", render):
                    self.assertTrue(companion.process_job(args, Path("/unused"), exchange, job))
                self.assertEqual("".join(rendered), companion.synthesis_transcript(clip["text"]))
                words = re.compile(r"[^\W_]+")
                self.assertEqual(
                    words.findall("".join(rendered)),
                    words.findall(companion.normalize_for_voxcpm2(clip["text"])),
                )
                self.assertTrue(all(len(part.encode()) <= companion.PART_BYTES for part in rendered))
                self.assertEqual(len(rendered) > 1, clip["id"] == "long-explanation")
                body = exchange.events[-1][1]["wav"]
                with tempfile.TemporaryFile() as file:
                    file.write(body)
                    file.seek(0)
                    with wave.open(file, "rb") as wav:
                        self.assertEqual(wav.getnframes(), 48 * len(rendered))

    def test_checksum_and_timeout_report_failure(self):
        args = types.SimpleNamespace(timeout=600, timesteps=6)
        job = {"id": "job", "token": "lease", "text": "sample", "sha256": "wrong"}
        exchange = FakeExchange()
        self.assertFalse(companion.process_job(args, Path("/unused"), exchange, job))
        self.assertEqual(exchange.events[-1][1]["reason"], "script")
        job["sha256"] = hashlib.sha256(b"sample").hexdigest()
        with patch.object(companion, "render_part", side_effect=TimeoutError("test timeout")):
            self.assertFalse(companion.process_job(args, Path("/unused"), exchange, job))
        self.assertEqual(exchange.events[-1][1]["reason"], "timeout")


    def test_runner_subprocess_uses_installed_kit_and_cpu_defaults(self):
        args = types.SimpleNamespace(timeout=600, timesteps=6)
        with tempfile.TemporaryDirectory() as tmp:
            kit = Path(tmp)
            engine = kit / "runtime/build/bin/voxcpm2-cli"
            engine.parent.mkdir(parents=True)
            engine.write_text("""#!/usr/bin/env python3
import sys, wave
argv = sys.argv[1:]
assert '--cpu' in argv and argv[argv.index('--timesteps') + 1] == '6'
assert argv[argv.index('--text') + 1].split(')', 1)[1] in {
    'နာမဝိသေသနစု', 'Adjectival Phrase', 'ဆိုတာပါ', 'a tall man', 'ကဲ့သို့',
}
assert argv[-2].endswith('/models/VoxCPM2-BaseLM-Q8_0.gguf')
assert argv[-1].endswith('/models/VoxCPM2-Acoustic-F16.gguf')
with wave.open(argv[argv.index('--output') + 1], 'wb') as output:
    output.setparams((1, 2, 48000, 0, 'NONE', 'not compressed'))
    output.writeframes(b'\\x10\\x00' * 48)
""")
            engine.chmod(0o700)
            text = 'နာမဝိသေသနစု (Adjectival Phrase) ဆိုတာပါ။ "a tall man" ကဲ့သို့။'
            job = {"id": "job", "token": "lease", "text": text,
                   "sha256": hashlib.sha256(text.encode()).hexdigest()}
            exchange = FakeExchange()
            self.assertTrue(companion.process_job(args, kit, exchange, job))
            with tempfile.TemporaryFile() as file:
                file.write(exchange.events[-1][1]["wav"])
                file.seek(0)
                with wave.open(file, "rb") as wav:
                    self.assertEqual(wav.getnframes(), 5 * 48)

    def test_mixed_labels_and_examples_survive_without_display_punctuation(self):
        source = (
            'ကဲ၊ What an adjectival phrase is ကို ကြည့်ပါ။ '
            'နာမဝိသေသနစု (Adjectival Phrase) က နာမ် (Noun) ကို ရှင်းပြတယ်။ '
            '"a tall man" ကဲ့သို့၊ "the man in the green shirt" ကို ကြည့်ပါ။'
        )
        expected = (
            "ကဲ\nWhat an adjectival phrase is\nကို ကြည့်ပါ\n"
            "နာမဝိသေသနစု\nAdjectival Phrase\nက နာမ်\nNoun\nကို ရှင်းပြတယ်\n"
            "a tall man\nကဲ့သို့\nthe man in the green shirt\nကို ကြည့်ပါ"
        )
        self.assertEqual(companion.synthesis_transcript(source), expected)

    def test_nested_labels_keep_their_words_in_order(self):
        text = 'ကဲ {Subject [Core noun]} နဲ့ (Predicate {main verb}) ကို ကြည့်ပါ။ “Who [Subject]?”'
        spoken = companion.synthesis_transcript(text)
        self.assertNotRegex(spoken, r"[\[\]{}()]")
        self.assertEqual(
            spoken.split(),
            "ကဲ Subject Core noun နဲ့ Predicate main verb ကို ကြည့်ပါ Who Subject".split(),
        )

    def test_existing_grade_10_unit_3_board_checks(self):
        source = Path(__file__).resolve().parent.parent / "src/data/classroom/grammar-rule-foundations.json"
        topics = json.loads(source.read_text(encoding="utf-8"))["10:3"]["sections"]
        board = "ပုံစံကို ဘုတ်မှာ ဒီလို မှတ်ထားမယ်"
        for pattern, expected in [
            (topics[0]["patterns"][0], "Subject Predicate Verb Rest"),
            (topics[0]["patterns"][2], "There is or are True Subject Rest"),
            (
                topics[1]["patterns"][0],
                "Either Subject 1 or Subject 2 nearest Verb agreeing with Subject 2 Rest",
            ),
            (topics[1]["patterns"][2], "Neither or Either of Plural Noun Singular Verb"),
        ]:
            with self.subTest(pattern=pattern):
                spoken = companion.synthesis_transcript(f"{board} — {pattern}")
                self.assertEqual(spoken.split(), (board + " " + expected).split())
                self.assertEqual(companion.synthesis_transcript(spoken), spoken)
        question = topics[0]["rules"][0]
        spoken = companion.synthesis_transcript(question)
        self.assertIn("ဘယ်သူလဲ သို့မဟုတ် ဘာအရာလဲ", spoken)
        self.assertNotIn("/", spoken)

    def test_spoken_choices_and_quoted_examples(self):
        text = (
            'ကဲ Either...or / Neither...nor ကို ကြည့်ပါ။ [Verb (+s/es)] '
            '“Here it is.” / “There it goes.” {am/is/are} ကို ဖတ်ပါ။'
        )
        spoken = companion.synthesis_transcript(text)
        self.assertEqual(
            spoken.split(),
            "ကဲ Either or and Neither nor ကို ကြည့်ပါ Verb add S or E S "
            "Here it is There it goes am or is or are ကို ဖတ်ပါ".split(),
        )
        self.assertNotRegex(spoken, r"[/+\[\]{}()]")

    def test_synthesis_keeps_internal_punctuation_in_meaningful_text(self):
        self.assertEqual(
            companion.synthesis_transcript(
                "F(x) = 1,000.25. “I don't know,” she said. https://example.org/V3"
            ),
            "F(x) = 1,000.25\nI don't know she said\nhttps://example.org/V3",
        )

    def test_grouped_calculation_and_non_grammar_slashes_are_preserved(self):
        text = "Check [x + y] / 2 = 4. Paths A/B and https://example.org/have/has are valid."
        spoken = companion.synthesis_transcript(text)
        self.assertIn("[x + y] / 2 = 4", spoken)
        self.assertIn("A/B", spoken)
        self.assertIn("https://example.org/have/has", spoken)

    def test_isolates_each_bracketed_formula_with_its_english_connectors(self):
        text = (
            "ပထမတစ်ခုက — Either + [Subject 1] + or + [Subject 2 (nearest)] + "
            "[Verb agreeing with Subject 2] + [Rest]\n"
            "ဒုတိယတစ်ခုက — Neither + [Subject 1] + nor + [Subject 2 (nearest)] + "
            "{Positive Verb agreeing with Subject 2} + [Rest]\n"
            "တတိယတစ်ခုကကျတော့ — [Neither/Either] + of + [Plural Noun] + [Singular Verb]"
        )
        expected = [
            "ပထမတစ်ခုက",
            "Either subject 1, or subject 2 nearest. Verb agreeing with subject 2. Rest.",
            "ဒုတိယတစ်ခုက",
            "Neither subject 1, nor subject 2 nearest. Positive Verb agreeing with subject 2. Rest.",
            "တတိယတစ်ခုကကျတော့",
            "Neither or Either, of Plural Noun. Singular Verb.",
        ]
        rendered = []
        args = types.SimpleNamespace(timeout=600, timesteps=6)
        job = {
            "id": "formula",
            "token": "lease",
            "text": text,
            "sha256": hashlib.sha256(text.encode()).hexdigest(),
        }

        def render(_args, _kit, part, path, _beat):
            rendered.append(part)
            with wave.open(str(path), "wb") as wav:
                wav.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
                wav.writeframes(b"\x10\x00" * 48)

        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(companion, "render_part", side_effect=render):
                self.assertTrue(companion.process_job(args, Path(tmp), FakeExchange(), job))
        self.assertEqual(rendered, expected)
        self.assertEqual(job["text"], text)

    def test_nested_grammar_notation_keeps_words_in_the_formula(self):
        text = "ပုံစံက — [Subject]+{Predicate: Verb + Rest}"
        self.assertEqual(companion.synthesis_sections(text), ["ပုံစံက", "Subject. Predicate Verb. Rest."])

    def test_isolates_inline_labels_without_affecting_unrelated_text(self):
        text = "ဒီမှာ [Plural Noun] နဲ့ {Singular Verb} ကို ကြည့်ပါ။ နောက် [I] နဲ့ {V3}"
        self.assertEqual(
            companion.synthesis_sections(text),
            ["ဒီမှာ", "Plural Noun", "နဲ့", "Singular Verb", "ကို ကြည့်ပါ\nနောက်",
             "I", "နဲ့", "Verb Form Three"],
        )
        for unmodified in [
            'Read {Subject} and [Object].',
            'ကဲ `[Subject]` နဲ့ [x + y] / 2 https://example.org/[Subject] ကို ကြည့်ပါ။',
        ]:
            with self.subTest(text=unmodified):
                self.assertEqual(
                    companion.synthesis_sections(unmodified),
                    [companion.synthesis_transcript(unmodified)],
                )

    def test_numbered_board_formulas_speak_each_label_and_burmese_number(self):
        text = (
            "• ပုံစံ (၁): Subject+ Predicate: Verb + Rest\n"
            "• ပုံစံ (၂): Subject 1+ and + Subject 2 + Plural Verb + Rest\n"
            "• ပုံစံ (၃): There + is are+ True Subject+ Rest"
        )
        self.assertEqual(
            companion.synthesis_sections(text),
            [
                "ပုံစံ တစ်", "Subject. Predicate Verb. Rest.",
                "ပုံစံ နှစ်", "subject 1, and subject 2. Plural Verb. Rest.",
                "ပုံစံ သုံး", "There. is or are. True Subject. Rest.",
            ],
        )
        calculation = "• ပုံစံ (၁): 2 + 3 = 5"
        self.assertEqual(
            companion.synthesis_sections(calculation),
            [companion.synthesis_transcript(calculation)],
        )

    def test_parentheses_and_english_examples_get_separate_input(self):
        source = 'ကဲ (Adjectival Phrase) နဲ့ (ဥပမာ a tall man ပါ) “I saw a man.” ကို ကြည့်ပါ။'
        self.assertEqual(
            companion.synthesis_sections(source),
            ["ကဲ", "Adjectival Phrase", "နဲ့ ဥပမာ", "a tall man", "ပါ", "I saw a man.", "ကို ကြည့်ပါ"],
        )

    def test_origin_validation(self):
        with self.assertRaisesRegex(ValueError, "HTTPS"):
            companion.Exchange("http://localhost:1234", "token")
        with self.assertRaisesRegex(ValueError, "origin"):
            companion.Exchange("https://user:pass@example.org", "token")
        self.assertTrue(companion.Exchange("https://example.org", "token").url.endswith("?engine=voxcpm2"))


if __name__ == "__main__":
    unittest.main()
