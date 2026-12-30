"""Pure integrity verification for pinned ATM historical progress artifacts.

This module performs no IO of any kind: it only validates in-memory values.
A verified digest proves byte integrity of a pinned artifact only; it does
not confer approval of the artifact's content or of any state it describes.
"""

import hashlib
import json
import math
import re

_PROJECT = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}")
_MIN_FILES = 1
_MAX_FILES = 64
_MIN_BLOB_BYTES = 1
_MAX_BLOB_BYTES = 262144
_MAX_DEPTH = 32
_NAME_RE = re.compile(r"[a-z][a-z0-9_-]{0,47}\.json")
_DIGEST_RE = re.compile(r"[0-9a-f]{64}")


def _reject(message):
    raise ValueError(message)


def _validate_project(project):
    if type(project) is not str or not _PROJECT.fullmatch(project):
        _reject("invalid project identifier")


def _validate_expected(expected):
    if type(expected) is not dict:
        _reject("expected must be a dict")
    if not _MIN_FILES <= len(expected) <= _MAX_FILES:
        _reject("expected must list between 1 and 64 files")
    digests = set()
    for name, digest in expected.items():
        if type(name) is not str or _NAME_RE.fullmatch(name) is None:
            _reject("invalid artifact file name: %r" % (name,))
        if type(digest) is not str or _DIGEST_RE.fullmatch(digest) is None:
            _reject("invalid sha256 digest for %r" % (name,))
        if digest in digests:
            _reject("duplicate sha256 digest for %r" % (name,))
        digests.add(digest)


def _validate_blobs(blobs, expected):
    if type(blobs) is not dict:
        _reject("blobs must be a dict")
    for name in blobs:
        if type(name) is not str:
            _reject("blob keys must be exact str file names")
    if set(blobs) != set(expected):
        _reject("blobs must contain exactly the expected file names")
    for name, blob in blobs.items():
        if type(blob) is not bytes:
            _reject("blob for %r must be bytes" % (name,))
        if not _MIN_BLOB_BYTES <= len(blob) <= _MAX_BLOB_BYTES:
            _reject("blob for %r is outside the 1..262144 byte range" % (name,))


def _container_depth(text):
    """Return the deepest nesting level of JSON objects and arrays."""
    depth = 0
    max_depth = 0
    in_string = False
    escaped = False
    for ch in text:
        if in_string:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
        elif ch == '"':
            in_string = True
        elif ch in "{[":
            depth += 1
            if depth > max_depth:
                max_depth = depth
        elif ch in "}]":
            depth -= 1
    return max_depth


def _object_pairs(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            _reject("duplicate JSON object key: %r" % (key,))
        obj[key] = value
    return obj


def _parse_float(text):
    value = float(text)
    if not math.isfinite(value):
        _reject("non-finite JSON number: %s" % text)
    return value


def _parse_constant(token):
    _reject("non-finite JSON constant: %s" % token)


def _check_strings(value):
    if isinstance(value, str):
        for ch in value:
            if 0xD800 <= ord(ch) <= 0xDFFF:
                _reject("unpaired surrogate in JSON string")
    elif isinstance(value, dict):
        for key, item in value.items():
            _check_strings(key)
            _check_strings(item)
    elif isinstance(value, list):
        for item in value:
            _check_strings(item)


def _check_document(blob):
    try:
        text = blob.decode("utf-8")
    except UnicodeDecodeError:
        _reject("blob is not strict UTF-8")
    if _container_depth(text) > _MAX_DEPTH:
        _reject("JSON nesting deeper than 32 containers")
    try:
        document = json.loads(
            text,
            object_pairs_hook=_object_pairs,
            parse_float=_parse_float,
            parse_constant=_parse_constant,
        )
    except ValueError:
        raise
    if type(document) is not dict or not document:
        _reject("JSON document must be a nonempty object")
    _check_strings(document)


def verify(project, expected, blobs):
    """Verify pinned artifact blobs against expected SHA-256 digests.

    ``project`` must be a valid scoped identifier.  ``expected`` is a nonempty
    dict of at most 64 file names matching ``[a-z][a-z0-9_-]{0,47}\\.json``
    mapped to unique lowercase 64-hex-character SHA-256 digests.  ``blobs``
    is a dict with exactly the same keys holding 1..262144 byte values.

    Every blob must hash to its expected digest and decode as strict UTF-8
    JSON holding a nonempty object with no duplicate keys at any depth, no
    non-finite numbers (including float overflow), no unpaired surrogates,
    and no container nesting deeper than 32.

    Returns the set of verified digest strings.  Any invalid input raises
    ``ValueError``; verification is all-or-nothing.  Integrity of a hash
    alone never confers approval.
    """
    _validate_project(project)
    _validate_expected(expected)
    _validate_blobs(blobs, expected)
    for name, blob in blobs.items():
        if hashlib.sha256(blob).hexdigest() != expected[name]:
            _reject("sha256 mismatch for %r" % (name,))
        _check_document(blob)
    return set(expected.values())
