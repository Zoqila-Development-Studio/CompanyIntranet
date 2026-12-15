"""Read a mysqldump as data, without executing SQL or copying account tables.

Only MRBS areas, rooms, materialized entries and repeat rules are emitted. Keep
the output private: booking titles, notes and owner names may be personal data.
"""
import argparse
import json
import pathlib
import re

TABLES = {"mrbs_area": "areas", "mrbs_room": "rooms", "mrbs_entry": "entries", "mrbs_repeat": "repeats"}


def rows(text):
    """Parse the bounded VALUES subset emitted by mysqldump, never expressions."""
    i = 0
    while i < len(text):
        while i < len(text) and text[i] in " \r\n\t,":
            i += 1
        if i == len(text) or text[i] == ";":
            return
        if text[i] != "(":
            raise ValueError("Expected a VALUES tuple")
        i += 1
        row = []
        while True:
            while text[i].isspace():
                i += 1
            if text[i] == "'":
                i += 1
                value = []
                while i < len(text):
                    c = text[i]
                    i += 1
                    if c == "\\":
                        c = text[i]
                        i += 1
                        value.append({"0": "\0", "n": "\n", "r": "\r", "t": "\t", "Z": "\x1a"}.get(c, c))
                    elif c == "'":
                        if i < len(text) and text[i] == "'":
                            value.append("'")
                            i += 1
                        else:
                            break
                    else:
                        value.append(c)
                else:
                    raise ValueError("Unclosed SQL string")
                row.append("".join(value))
            else:
                end = i
                while end < len(text) and text[end] not in ",)":
                    end += 1
                token = text[i:end].strip()
                if token.upper() == "NULL":
                    row.append(None)
                elif re.fullmatch(r"-?\d+", token):
                    number = int(token)
                    # JSON consumers use IEEE-754 numbers. Keep larger SQL
                    # integers exact across the Python -> JSON -> Node boundary.
                    row.append(number if abs(number) <= 9007199254740991 else token)
                elif re.fullmatch(r"-?\d+\.\d+", token):
                    row.append(token)
                else:
                    raise ValueError("Unsupported VALUES expression")
                i = end
            while i < len(text) and text[i].isspace():
                i += 1
            if i >= len(text) or text[i] not in ",)":
                raise ValueError("Invalid VALUES delimiter")
            delimiter = text[i]
            i += 1
            if delimiter == ")":
                break
        yield row


def convert(text):
    data = {key: [] for key in TABLES.values()}
    for table, key in TABLES.items():
        schema = re.search(r"CREATE TABLE `" + table + r"`\s*\(([\s\S]*?)\)\s*ENGINE", text)
        if not schema:
            continue
        columns = re.findall(r"^\s*`([^`]+)`\s", schema[1], re.M)
        for insert in re.finditer(r"^INSERT INTO `" + table + r"`(?:\s*\(([^\n]*?)\))?\s+VALUES\s*", text, re.M):
            selected = re.findall(r"`([^`]+)`", insert[1]) if insert[1] else columns
            end = insert.end()
            quoted = False
            while end < len(text):
                c = text[end]
                if c == "\\" and quoted:
                    end += 2
                    continue
                if c == "'":
                    quoted = not quoted
                if c == ";" and not quoted:
                    break
                end += 1
            if end == len(text):
                raise ValueError("Unterminated INSERT")
            for values in rows(text[insert.end():end]):
                if len(values) != len(selected):
                    raise ValueError("Column count does not match " + table)
                data[key].append(dict(zip(selected, values)))
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=pathlib.Path)
    parser.add_argument("output", type=pathlib.Path)
    parser.add_argument("--source", default="mrbs-archive")
    args = parser.parse_args()
    if args.file.stat().st_size > 64 * 1024 * 1024:
        raise ValueError("Dump exceeds 64 MB; request a filtered export")
    data = convert(args.file.read_text(encoding="utf-8"))
    args.output.write_text(json.dumps({"source": args.source, "data": data}), encoding="utf-8")
    print(json.dumps({"counts": {k: len(v) for k, v in data.items()}, "accountTablesCopied": 0}))


if __name__ == "__main__":
    main()
