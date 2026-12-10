"""Conservative deterministic translation anomaly candidate checks."""
import html, re, unicodedata

_TAG = re.compile(r'<[^>]*>')
_WORD = re.compile(r"[\w]+(?:['’][\w]+)?", re.UNICODE)
_NUM = re.compile(r'\d+(?:[.,:/-]\d+)*')
_HEB = re.compile(r'[\u0590-\u05ff]')
_LATIN = re.compile(r'[A-Za-z]')
_CYRILLIC = re.compile(r'[\u0400-\u04ff]')
_HANGUL = re.compile(r'[\uac00-\ud7af]')
_LATN_LANGS = {'en', 'fr', 'es'}


def _plain(s):
    return html.unescape(_TAG.sub(' ', s or '')).strip()


def findings(source, target, language):
    """Return stable candidate labels; these are review leads, not verdicts."""
    out = []
    if source is None or not str(source).strip(): out.append('missing_source')
    if target is None or not str(target).strip(): out.append('missing_target'); return out
    s, t = _plain(str(source)), _plain(str(target))
    if s == t: out.append('identical_raw_text')
    if _HEB.search(t) and language != 'yi': out.append('unexpected_hebrew_script')
    if language == 'yi' and _LATIN.search(t): out.append('unexpected_latin_script')
    if language == 'ru' and _LATIN.search(t): out.append('unexpected_latin_script')
    if language in _LATN_LANGS and _CYRILLIC.search(t): out.append('unexpected_cyrillic_script')
    if language == 'ko' and _LATIN.search(t) and not _HANGUL.search(t): out.append('unexpected_latin_script')
    sn, tn = _NUM.findall(s), _NUM.findall(t)
    if sn and not tn: out.append('source_numbers_absent')
    elif tn and not sn: out.append('target_numbers_absent_in_source')
    elif sn and tn and sorted(sn) != sorted(tn): out.append('number_sequence_mismatch')
    if bool(re.search(r'<\s*/?\s*(?:big|strong|em|i|b)\b', str(source), re.I)) != bool(re.search(r'<\s*/?\s*(?:big|strong|em|i|b)\b', str(target), re.I)):
        out.append('markup_presence_mismatch')
    # Long unexplained source references may have been omitted in the translation.
    refs = re.findall(r'\b(?:[A-Z][a-z]+\s+\d+[ab](?::\d+)?|דף\s*[א-ת״׳]+)', s)
    if refs and not any(re.sub(r'\s+', '', ref).lower() in re.sub(r'\s+', '', t).lower() for ref in refs):
        out.append('source_reference_unmatched')
    sw, tw = _WORD.findall(s), _WORD.findall(t)
    if len(sw) >= 8 and len(tw) >= 3:
        ratio = len(tw) / len(sw)
        if ratio < .12: out.append('very_short_target_ratio')
        elif ratio > 8: out.append('very_long_target_ratio')
    if any(ch=='\ufffd' or 0xd800<=ord(ch)<=0xdfff or (ord(ch)<32 and ch not in '\n\r\t') for ch in target):
        out.append('invalid_unicode')
    tags = []
    for close,name in re.findall(r'<(/?)(b|i|em|strong|big|small|sup|span)\b[^>]*>',target,re.I):
        name=name.lower()
        if close:
            if not tags or tags.pop()!=name:
                out.append('broken_markup'); break
        else: tags.append(name)
    else:
        if tags: out.append('broken_markup')
    if re.search(r'```|\*\*[^*]+\*\*',target): out.append('unexpected_markdown')
    if abs(len(s.splitlines())-len(t.splitlines()))>=2: out.append('paragraph_boundary_difference')
    plain_he = ''.join(c for c in unicodedata.normalize('NFD',s) if not unicodedata.combining(c))
    if language in _LATN_LANGS and re.search(r'\bרבי\b',plain_he) and not re.search(r'\br(?:abbi|abí|av|abi|\.)',t,re.I):
        out.append('rabbinic_title_candidate')
    # Hebrew-like proper names/transliterations: low-confidence signals only.
    if language in _LATN_LANGS and re.search(r'\b(?:Rabbi|R\.)\b', s, re.I) and not re.search(r'\b(?:Rabbi|R\.)\b', t, re.I):
        out.append('rabbinic_name_marker_missing')
    if language == 'ru' and re.search(r'\b(?:Rabbi|R\.)\b', s, re.I) and not _CYRILLIC.search(t):
        out.append('rabbinic_name_rendering_candidate')
    return out
