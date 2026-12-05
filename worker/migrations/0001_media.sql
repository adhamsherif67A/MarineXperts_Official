CREATE TABLE IF NOT EXISTS board_media (
    id TEXT PRIMARY KEY,
    gallery_key TEXT NOT NULL CHECK (
        gallery_key IN ('school-ils', 'school-fls', 'school-zas', 'behind-the-waves')
    ),
    media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video')),
    provider TEXT NOT NULL CHECK (provider = 'r2'),
    asset_id TEXT NOT NULL UNIQUE,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
    caption TEXT NOT NULL DEFAULT '',
    alt_text TEXT NOT NULL DEFAULT '',
    display_order INTEGER NOT NULL DEFAULT 0,
    upload_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (upload_status IN ('pending', 'processing', 'ready', 'failed')),
    is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS board_media_gallery_order
    ON board_media (gallery_key, is_published, display_order, created_at);

CREATE INDEX IF NOT EXISTS board_media_upload_status
    ON board_media (upload_status, created_at);

CREATE TABLE IF NOT EXISTS board_monthly_usage (
    usage_month TEXT PRIMARY KEY,
    class_a_ops INTEGER NOT NULL DEFAULT 0 CHECK (class_a_ops >= 0),
    class_b_ops INTEGER NOT NULL DEFAULT 0 CHECK (class_b_ops >= 0)
);

CREATE TABLE IF NOT EXISTS board_storage_usage (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    active_bytes INTEGER NOT NULL DEFAULT 0 CHECK (active_bytes >= 0)
);

INSERT OR IGNORE INTO board_storage_usage (id, active_bytes) VALUES (1, 0);
