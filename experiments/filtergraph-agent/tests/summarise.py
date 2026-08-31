"""Prints the parts of an ffprobe dump that the invariants care about."""
import json, sys

d = json.load(open(sys.argv[1]))
print("  duration: %.2fs" % float(d["format"]["duration"]))
for s in d["streams"]:
    if s["codec_type"] == "video":
        print("  video:    %sx%s  %s  %s  %s" % (
            s["width"], s["height"], s["r_frame_rate"], s["pix_fmt"], s["codec_name"]))
    else:
        print("  audio:    %s  %sHz" % (s["codec_name"], s.get("sample_rate", "?")))
