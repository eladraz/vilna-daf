"""Read the tracked Vilna offline corpus without modifying it."""
from pathlib import Path
import gzip, hashlib, json, re

LANGUAGES = ('en', 'ru', 'yi', 'fr', 'es', 'ko')


# Checked in order against the English edition. Only the final hadran
# lacks an English counterpart. Recheck alignment if either array changes.
CHECKED_ENDINGS = {
    "55a": "168a8cb7091dd7d6bf1a247bde8209f2b9bbcdb6a713b33adb3fe0a92fbfa7b2",
    "83a": "c65760e3e79fe2aee1238d9d7c6e861dd191e6ddad1d68f367eaf4df8aeabce7",
    "93a": "b083be9038f6a66190f9f4d6d634f70b0fe708c6adfb796720c03484c8b2a4c1",
    "111a": "25d1793948c584cfff38aaa51c70fcf6395a2a0319dd6378f433e5d47814b810",
    "119b": "7188be3f0a4a44198ec65b974554a7074f4ac178f00b50a38dda5cd416db1dd8"
}


def checked_ending(tractate, page, language, source, target):
    if tractate != "Bava Kamma" or language != "en" or page not in CHECKED_ENDINGS:
        return False
    data = json.dumps([source, target], ensure_ascii=False).encode()
    return hashlib.sha256(data).hexdigest() == CHECKED_ENDINGS[page]


def _strings(value):
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return value
    return []


def iter_records(root: Path, *, tractates=(), dafs=(), languages=(), pages=None):
    root = Path(root)
    tractate_filter = {str(v).casefold() for v in tractates}
    daf_filter = {str(v).casefold() for v in dafs}
    language_filter = {str(v).casefold() for v in languages}
    if (root / 'data' / 'offline').is_dir():
        root = root / 'data' / 'offline'
    elif (root / 'offline').is_dir():
        root = root / 'offline'
    for path in sorted(root.glob('*/*.json.gz')):
        tractate = path.parent.name
        if tractate_filter and tractate.casefold() not in tractate_filter:
            continue
        match = re.fullmatch(r'(\d+)([ab])\.json\.gz', path.name)
        if not match:
            continue
        daf, amud = int(match.group(1)), match.group(2)
        if pages is not None and (tractate, f'{daf}{amud}') not in pages:
            continue
        if daf_filter and f'{daf}{amud}'.casefold() not in daf_filter:
            continue
        with gzip.open(path, 'rt', encoding='utf-8') as f:
            page = json.load(f)
        langs = page.get('langs') or {}
        source_values = _strings((langs.get('he') or {}).get('gemara'))
        for language in LANGUAGES:
            if language_filter and language.casefold() not in language_filter:
                continue
            target_values = _strings((langs.get(language) or {}).get('gemara'))
            aligned = checked_ending(tractate, f"{daf}{amud}", language, source_values, target_values)
            for i in range(max(len(source_values), len(target_values))):
                source_present = i < len(source_values) and isinstance(source_values[i],str) and bool(source_values[i].strip())
                target_present = i < len(target_values) and isinstance(target_values[i],str) and bool(target_values[i].strip())
                source_info = (page.get('sources') or {}).get('gemara', {}).get('he') or {}
                target_info = (page.get('sources') or {}).get('gemara', {}).get(language) or {}
                source_visible = (not source_present or source_info.get('show') is True)
                target_visible = (not target_present or target_info.get('show') is True)
                source = source_values[i] if source_present and source_visible else ''
                target = target_values[i] if target_present and target_visible else ''
                yield {
                    'id': f'{tractate}/{daf}{amud}/gemara/{i}/{language}',
                    'tractate': tractate, 'daf': daf, 'amud': amud,
                    'language': language, 'index': i,
                    'source': source, 'target': target,
                    'source_present': source_present, 'target_present': target_present,
                    'source_visible': source_visible, 'target_visible': target_visible,
                    'provenance': {
                        'file': str(path.relative_to(root.parent.parent) if root.name == 'offline' and root.parent.name == 'data' else path.relative_to(root.parent)), 'page_ref': page.get('ref'),
                        'page': page.get('page', {}).get('ref'),
                        'array': f'langs.{language}.gemara',
                        'source_array': 'langs.he.gemara',
                        'source_title': source_info.get('title'), 'target_title': target_info.get('title'),
                        'source_license': source_info.get('license'), 'target_license': target_info.get('license'),
                        'original_translator_model': target_info.get('model'), 'target_mt': bool(target_info.get('mt')), 'source_show': source_info.get('show'), 'target_show': target_info.get('show'),
                        'checked_ending': aligned, 'source_length': len(source_values),
                        'target_length': len(target_values),
                    },
                }
