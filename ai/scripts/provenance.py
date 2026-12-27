"""Quy tắc truy xuất nguồn dữ liệu (`origin`) và ngày tạo cho các script AI.

- `origin` chỉ nhận `team`, `public`, `synthetic`.
- Dữ liệu tổng hợp được phép dùng cho train, validation/test và báo cáo kỹ thuật;
  script huấn luyện/đánh giá vẫn dừng nếu gặp `origin=synthetic` trừ khi có
  `--allow-synthetic`, và phải ghi rõ nguồn synthetic, ngày tạo, không trình bày
  như dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật.
- Mỗi `origin` dùng trong dữ liệu phải có mục tương ứng trong `ai/data/SOURCES.md`.
"""
from __future__ import annotations

import csv
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, Mapping

ALLOWED_ORIGINS = ("team", "public", "synthetic")
DEFAULT_SOURCES_PATH = Path(__file__).resolve().parent.parent / "data" / "SOURCES.md"


class ProvenanceError(Exception):
    """Lỗi quy tắc nguồn dữ liệu; script gọi bắt lỗi và trả mã thoát 2."""


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def utc_now_iso(now: datetime | None = None) -> str:
    return (now or utc_now()).astimezone(timezone.utc).isoformat()


def utc_date(now: datetime | None = None) -> str:
    return (now or utc_now()).astimezone(timezone.utc).strftime("%Y-%m-%d")


def validate_origin(value: object, context: str = "") -> str:
    origin = str(value or "").strip()
    prefix = f"{context}: " if context else ""
    if not origin:
        raise ProvenanceError(f"{prefix}thiếu origin")
    if origin not in ALLOWED_ORIGINS:
        raise ProvenanceError(
            f"{prefix}origin không hợp lệ {origin!r}; chỉ chấp nhận {', '.join(ALLOWED_ORIGINS)}"
        )
    return origin


def origin_counts(rows: Iterable[Mapping[str, object]], label: str = "dữ liệu") -> Counter[str]:
    counts: Counter[str] = Counter()
    for index, row in enumerate(rows, start=2):
        origin = validate_origin(row.get("origin"), f"{label} dòng {index}")
        counts[origin] += 1
    return counts


def read_csv_origins(path: Path) -> Counter[str]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        fieldnames = reader.fieldnames or []
        if "origin" not in fieldnames:
            raise ProvenanceError(f"{path.name}: thiếu cột origin")
        return origin_counts(reader, path.name)


def combine_origins(*counters: Mapping[str, int]) -> Counter[str]:
    total: Counter[str] = Counter()
    for counter in counters:
        total.update(counter)
    return total


def origin_summary(origins: Mapping[str, int] | Iterable[str]) -> dict[str, object]:
    if isinstance(origins, Mapping):
        counts = Counter({str(key): int(value) for key, value in origins.items()})
    else:
        counts = Counter(origins)
    present = sorted(origin for origin, count in counts.items() if count > 0)
    if len(present) == 1:
        origin = present[0]
    elif not present:
        origin = ""
    else:
        origin = "mixed"
    return {
        "origin": origin,
        "origin_counts": {key: counts[key] for key in sorted(counts) if counts[key] > 0},
    }


def parse_sources_md(path: Path) -> set[str]:
    origins: set[str] = set()
    if not path.exists():
        return origins
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if line.startswith("- origin:"):
            value = line.split(":", 1)[1].strip()
            if value:
                origins.add(value)
    return origins


def ensure_sources_covered(
    origins: Iterable[str],
    sources_path: Path = DEFAULT_SOURCES_PATH,
) -> None:
    wanted = sorted({str(origin).strip() for origin in origins if str(origin).strip()})
    available = parse_sources_md(sources_path)
    missing = [origin for origin in wanted if origin not in available]
    if missing:
        raise ProvenanceError(
            f"Chưa có mục nguồn origin={', '.join(missing)} trong {sources_path}; "
            "không nạp dữ liệu theo quy tắc docs/ai-spec.md."
        )


def guard_not_synthetic(
    origins: Mapping[str, int],
    allow_synthetic: bool,
    label: str = "dữ liệu",
) -> bool:
    synthetic_count = int(origins.get("synthetic", 0))
    if synthetic_count <= 0:
        return False
    if not allow_synthetic:
        raise ProvenanceError(
            f"DỪNG: gặp origin=synthetic trong {label} ({synthetic_count} dòng). "
            "Dữ liệu tổng hợp được phép dùng cho train, validation/test và báo cáo kỹ thuật; "
            "thêm --allow-synthetic nếu thật sự muốn chạy, đồng thời phải ghi rõ nguồn "
            "synthetic và ngày tạo, không được trình bày như dữ liệu người dùng thật hay "
            "kết quả chính thức trên người dùng thật."
        )
    print(
        f"CẢNH BÁO: đang chạy trên dữ liệu tổng hợp origin=synthetic trong {label} "
        "do có --allow-synthetic; kết quả chỉ dùng cho train, validation/test và báo cáo "
        "kỹ thuật, phải ghi rõ nguồn synthetic và ngày tạo, không được trình bày như dữ "
        "liệu người dùng thật hay kết quả chính thức trên người dùng thật."
    )
    return True


def format_provenance_line(origin: str, generated_at: str) -> str:
    return f"Nguồn dữ liệu: origin={origin} | Ngày tạo: {generated_at}"


def table_provenance(origin: str, generated_at: str) -> str:
    return f"*{format_provenance_line(origin, generated_at)}*"


def markdown_provenance_block(origin: str, generated_at: str, *, synthetic: bool = False) -> list[str]:
    lines = [
        f"> **Nguồn dữ liệu:** `origin={origin}`.",
        f"> **Ngày tạo:** {generated_at}.",
    ]
    if synthetic or origin in ("synthetic", "mixed"):
        lines.append(
            "> **Cảnh báo:** Kết quả từ dữ liệu tổng hợp chỉ dùng cho train, validation/test "
            "và báo cáo kỹ thuật; phải ghi rõ nguồn synthetic, không được trình bày như dữ "
            "liệu người dùng thật hay kết quả chính thức trên người dùng thật."
        )
    return lines


def warning_text(origin: str) -> str:
    if origin in ("synthetic", "mixed"):
        return (
            "Kết quả từ dữ liệu tổng hợp chỉ dùng cho train, validation/test và báo cáo kỹ thuật; "
            "phải ghi rõ nguồn synthetic, không được trình bày như dữ liệu người dùng thật hay "
            "kết quả chính thức trên người dùng thật."
        )
    return ""


def dataset_label(origin: str) -> str:
    """Mô tả nguồn dữ liệu bằng tiếng Việt, không gán nhãn tổng hợp cho dữ liệu thật."""
    if origin == "team":
        return "Dữ liệu nhóm tự thu (origin=team)"
    if origin == "public":
        return "Dữ liệu công khai (origin=public)"
    if origin == "mixed":
        return "Dữ liệu hỗn hợp có cả dữ liệu tổng hợp (origin=mixed)"
    return "Dữ liệu demo tổng hợp (origin=synthetic)"
