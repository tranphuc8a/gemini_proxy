from typing import Literal

try:
    from pydantic_settings import BaseSettings, SettingsConfigDict
except Exception:  # pragma: no cover - pydantic v1 fallback
    from pydantic import BaseSettings  # type: ignore[attr-defined]

    SettingsConfigDict = dict  # type: ignore[assignment,misc]


class Settings(BaseSettings): # type: ignore
    # Database
    DB_HOST: str = "localhost"
    DB_PORT: int = 3306
    DB_DATABASE: str = "gemini_proxy_db"
    DB_USERNAME: str = "root"
    DB_PASSWORD: str = ""
    # A full SQLAlchemy *async* URL that overrides the DB_* fields above. The
    # production database (MySQL on Aiven) is not reachable from every laptop,
    # and the course importer and the course web pages need *a* database to be
    # worked on locally: `sqlite+aiosqlite:///data/dev.sqlite3` is enough.
    DB_URL: str = ""

    # Where JSON data files are written. Empty means "probe for a writable
    # location" (see src/application/utils/data_paths.py) -- normally ./data,
    # falling back to the system temp dir on a read-only deployment such as
    # Vercel. Set it explicitly when a volume is mounted.
    DATA_DIR: str = ""

    # App
    APP_PORT: int = 6789
    API_PREFIX: str = "/api/v1"
    JWT_SECRET: str | None = None
    ADMIN_USERNAME: str = "admin"
    ADMIN_PASSWORD: str = "change-me"
    ADMIN_SECRET_KEY: str = "change-me-before-production"
    
    # Gemini API
    GEMINI_URL: str | None = None
    GEMINI_API_KEY: str | None = None
    GEMINI_TIMEOUT_SECONDS: int = 300
    # AI provider: auto preserves the existing Gemini/LiteLLM selection.
    AI_PROVIDER: Literal["auto", "hive", "litellm", "gemini"] = "auto"
    # Direct Hive OpenAI-compatible API; no LiteLLM proxy process is required.
    HIVE_API_BASE: str = "https://api-cdn.thehive.ai/api/v3"
    HIVE_API_KEY: str = ""
    # Optional Hive models available alongside the selected default provider.
    AI_HIVE_MODELS: str = "deepseek-ai/deepseek-v4.1-flash-1017"
    # Optional OpenAI-compatible LiteLLM proxy. When set, it serves both /ai and /gemini.
    LITELLM_API_BASE: str = ""
    LITELLM_MASTER_KEY: str = ""
    # CORS
    # Comma-separated list of allowed origins, or '*' to allow all origins.
    # Example: "http://localhost:5173,http://127.0.0.1:5173"
    FRONTEND_ALLOWED_ORIGINS: str = "*"
    # This deployment's own MongoDB, used by the "mongo" storage backend of the
    # editor apps. Unrelated to the mongo-administrator, which connects to
    # whatever server its user logs into. Empty means the backend is unavailable.
    MONGO_URI: str = ""
    MONGO_DATABASE: str = "gemini_proxy"
    MONGO_CONNECT_TIMEOUT: int = 10

    MARKDOWN_STORAGE_BACKEND: str = "json"
    MARKDOWN_JSON_FILE: str = "data/markdown-files.json"
    # The default is public (it is in this file): the server accepts it only from
    # this machine itself (loopback, no proxy) unless MARKDOWN_ALLOW_DEFAULT_KEY is
    # true. Set a private value on every deployment (Q1, ke-hoach §6).
    MARKDOWN_ADMIN_KEY: str = "markdown-editor-admin-2024"
    MARKDOWN_ALLOW_DEFAULT_KEY: bool = False
    # How long an unlocked browser stays unlocked. The key itself is never
    # stored client-side; what the browser keeps is a signed token that expires.
    MARKDOWN_SESSION_HOURS: int = 12
    # Wrong admin keys / forged sessions per client address before 429 (Retry-After).
    MARKDOWN_ADMIN_MAX_FAILURES: int = 20
    MARKDOWN_ADMIN_FAILURE_WINDOW_S: int = 600
    # False (the default) = the store is PRIVATE: reading the stored documents
    # (GET /markdown/files, /markdown/sync/changes and /markdown/docs/{id})
    # needs the administrator too. History, trash and share links always do.
    MARKDOWN_PUBLIC_READ: bool = False
    # Read-only share links (/markdown/shares, /markdown/shared).
    MARKDOWN_SHARES_JSON_FILE: str = "data/markdown-shares.json"
    MARKDOWN_MAX_SHARES: int = 50
    MARKDOWN_SHARE_READS_PER_MIN: int = 120
    # Size budget of the markdown API, in UTF-8 bytes. One request body may not
    # exceed 4.5 MB on Vercel, and JSON escaping of "\n" and '"' makes a body larger
    # than its text, so: a share snapshot <= 2 MB (this setting), one synced document
    # <= 3.5 MB and one sync push <= 4 MB (md-sync, below).
    # Raising MARKDOWN_SHARE_MAX_BYTES above 2 MB risks hitting the platform limit.
    MARKDOWN_SHARE_MAX_BYTES: int = 2_000_000
    # Delta sync (/markdown/sync/*, /markdown/docs/*; md-sync M4a): one record per node of
    # the editor's tree. Tables (markdown_docs, markdown_doc_revisions, markdown_meta) are
    # created on first use. Raising either limit past 3.5 MB / 4 MB risks the 4.5 MB body
    # limit of the platform.
    MARKDOWN_DOCS_JSON_FILE: str = "data/markdown-docs.json"
    MARKDOWN_DOC_MAX_BYTES: int = 3_500_000
    MARKDOWN_PUSH_MAX_BYTES: int = 4_000_000
    MARKDOWN_MAX_DOCS: int = 20_000
    # What the OLD whole-tree PUT /markdown/files does once the store has been copied to the
    # delta store: "reject" (the default since the new editor shipped, M4b: 409 md_legacy_client,
    # GET /files rebuilds the tree from the delta store - an old editor must not overwrite what
    # other devices synced) or "allow" (the old editor keeps working on the old store, which the
    # new editor no longer reads). Anything else counts as "reject". Until the first sync call has
    # copied the old store nothing changes either way.
    MARKDOWN_LEGACY_PUT: str = "reject"
    # Version history of each document: the newest MARKDOWN_HISTORY_KEEP_RECENT, the newest
    # of each local day (MARKDOWN_HISTORY_TZ) for MARKDOWN_HISTORY_DAILY_DAYS days, and named
    # ones; edits of one device within MARKDOWN_HISTORY_COALESCE_S seconds share one row.
    MARKDOWN_HISTORY_KEEP_RECENT: int = 50
    MARKDOWN_HISTORY_DAILY_DAYS: int = 90
    MARKDOWN_HISTORY_COALESCE_S: int = 600
    MARKDOWN_HISTORY_TZ: str = "+07:00"
    # A deleted node (tombstone) and its history are dropped after this many days; a device
    # away for longer re-reconciles with the server.
    MARKDOWN_TOMBSTONE_DAYS: int = 90

    # graphuc (/graphuc front-end): graph drawings saved server-side.
    GRAPHUC_STORAGE_BACKEND: str = "json"
    GRAPHUC_JSON_FILE: str = "data/graphuc-graphs.json"
    GRAPHUC_ADMIN_KEY: str = "graphuc-admin-2024"
    GRAPHUC_SESSION_HOURS: int = 12

    # Where the two administrators mirror their login sessions: json | mysql | mongo.
    # Sessions last until the user logs out, so the only question is whether the
    # mirror survives. "json" writes a file, which on a serverless platform sits
    # in a per-instance temp directory and is therefore lost between requests --
    # that is what made users log in again and again. Pick mysql or mongo there.
    ADMIN_SESSION_BACKEND: str = "json"

    # SQL administrator (/sql-administrator front-end)
    # Sessions are sealed with this key before being written to disk; rotating it
    # invalidates every stored login.
    SQLADMIN_SECRET_KEY: str = "change-me-sqladmin"
    SQLADMIN_SESSION_FILE: str = "data/sqladmin-sessions.json"
    SQLADMIN_PERSIST_SESSIONS: bool = True
    SQLADMIN_CONNECT_TIMEOUT: int = 10
    SQLADMIN_STATEMENT_TIMEOUT: int = 60
    SQLADMIN_POOL_SIZE: int = 5
    SQLADMIN_MAX_ROWS: int = 10000
    # MongoDB administrator (/mongo-administrator front-end)
    # Sessions are sealed with this key before being written to disk; rotating it
    # invalidates every stored login. The whole connection URI is the credential
    # here, so it is the URI that gets sealed.
    MONGOADMIN_SECRET_KEY: str = "change-me-mongoadmin"
    MONGOADMIN_SESSION_FILE: str = "data/mongoadmin-sessions.json"
    MONGOADMIN_PERSIST_SESSIONS: bool = True
    MONGOADMIN_CONNECT_TIMEOUT: int = 10
    MONGOADMIN_OPERATION_TIMEOUT: int = 60
    MONGOADMIN_POOL_SIZE: int = 10
    MONGOADMIN_MAX_DOCUMENTS: int = 1000

    # HTTP forward proxy (/proxy/request, used by the postman-lite web app)
    # A browser cannot call an API that sends no CORS headers; forwarding the
    # request server-side removes that limit. It also makes the backend reachable
    # as a forward proxy, so turn it off or pin the host list when the API is
    # exposed publicly.
    PROXY_ENABLED: bool = True
    # Comma-separated hostname patterns ("api.example.com,*.internal") or "*".
    PROXY_ALLOWED_HOSTS: str = "*"
    PROXY_TIMEOUT_SECONDS: float = 60.0
    PROXY_MAX_BYTES: int = 10 * 1024 * 1024
    # Off by default: testers routinely point the tool at boxes with self-signed
    # certificates, and refusing would make it weaker than the curl it prints.
    PROXY_VERIFY_TLS: bool = False

    # postman-lite-pro workspace sync (/postman/*)
    # "json" keeps everything in one file and needs no database, which is how
    # the tool is normally run; "mysql" creates its tables on first use.
    POSTMAN_STORAGE_BACKEND: str = "json"
    POSTMAN_JSON_FILE: str = "data/postman-workspaces.json"
    POSTMAN_MAX_HISTORY: int = 500

    # Personal spending app (/spending/*): one JSON document per workspace.
    # Same backends as postman; "mysql" and "mongo" are what the app offers.
    SPENDING_STORAGE_BACKEND: str = "json"
    SPENDING_JSON_FILE: str = "data/spending-workspaces.json"
    # Largest document (UTF-8 bytes of its JSON) a workspace may hold. Vercel
    # rejects request bodies over 4.5 MB, so a bigger limit could never be saved.
    SPENDING_MAX_BYTES: int = 4_000_000

    # Run source code (/run/*) through a provider the user picks. The backend is
    # normally serverless (no compiler, no sandbox), so most providers are remote
    # services; the client names one by id and never sends an address.
    RUN_ENABLED: bool = True
    RUN_DEFAULT_PROVIDER: str = "wandbox"
    # Piston (github.com/engineer-man/piston). Empty = not configured: the public
    # emkc.org instance became whitelist-only on 2026-02-15 (verified: every call is
    # refused), so point this at a Piston of your own (docs/code-studio-api.md).
    RUN_PISTON_URL: str = ""
    RUN_PISTON_KEY: str = ""
    # Judge0 CE. Empty means "not configured" (the provider reports itself
    # unavailable). The key header differs per deployment (self-hosted Judge0:
    # X-Auth-Token); RUN_JUDGE0_LANGUAGE_IDS overrides ids, e.g. "cpp=105,c=103".
    RUN_JUDGE0_URL: str = ""
    RUN_JUDGE0_KEY: str = ""
    RUN_JUDGE0_KEY_HEADER: str = "X-Auth-Token"
    RUN_JUDGE0_LANGUAGE_IDS: str = ""
    # Wandbox needs no key. RUN_WANDBOX_COMPILERS overrides compiler names that
    # Wandbox retired, e.g. "cpp=gcc-head,python=cpython-head".
    RUN_WANDBOX_URL: str = "https://wandbox.org/api"
    RUN_WANDBOX_COMPILERS: str = ""
    # `local` executes code with the programs installed on THIS machine. It is NOT
    # a sandbox: leave it off anywhere untrusted people can reach the API. When
    # on, it still requires an administrator session. The six tool settings
    # override where g++, gcc, javac, java, python and node are looked for.
    RUN_LOCAL_ENABLED: bool = False
    RUN_LOCAL_GCC: str = ""
    RUN_LOCAL_GXX: str = ""
    RUN_LOCAL_JAVAC: str = ""
    RUN_LOCAL_JAVA: str = ""
    RUN_LOCAL_PYTHON: str = ""
    RUN_LOCAL_NODE: str = ""
    # Runs per minute per client address (administrators are exempt).
    RUN_RATE_PER_MIN: int = 20
    # Ceiling for one HTTP call to a remote provider, in seconds.
    RUN_HTTP_TIMEOUT_S: float = 30.0

    # Where the rate limits of /run, /codestore and /wiki are counted. The backend runs
    # on several serverless instances that cannot see each other's memory, so a
    # limit kept in memory only slows an attacker down.
    #   memory   - per process (development, tests)
    #   database - a small table in the application's SQL database
    #   mongo    - a collection in MONGO_URI (never chosen by `auto`)
    #   auto     - `database` when the database is a real MySQL (not SQLite, not a
    #              test run), else `memory`
    # When the shared counter fails the instance logs a warning and counts in
    # memory for a while (it never takes a request down).
    RATE_LIMIT_BACKEND: str = "auto"
    # Seconds one call to the shared counter may take before it counts as failed.
    RATE_LIMIT_TIMEOUT_S: float = 2.0

    # Code Studio store (/codestore/*): code snippets and projects synced between
    # devices. A workspace is reached with a secret key shown once at creation.
    CODESTORE_STORAGE_BACKEND: str = "json"
    CODESTORE_JSON_FILE: str = "data/codestore.json"
    # Records (snippets, projects and deletion tombstones) one workspace may hold.
    CODESTORE_MAX_ITEMS: int = 2000
    # New workspaces one client address may create per hour.
    CODESTORE_WORKSPACES_PER_HOUR: int = 10
    # A deletion tombstone is kept this long (so a device that was offline
    # learns about it), then may be discarded to make room.
    CODESTORE_TOMBSTONE_DAYS: int = 90
    # Read-only share links one workspace may have active at once, and how many
    # public reads of a share one client address may make per minute.
    CODESTORE_MAX_SHARES: int = 50
    CODESTORE_SHARE_READS_PER_MIN: int = 120

    # Personal Wiki store (/wiki/*): notes and flash cards synced between devices.
    # Same access model as /codestore: a workspace is reached with a secret key
    # shown once at creation (`X-Wiki-Key`). `json`, `mysql` or `mongo`; the
    # request may override it with `?backend=`.
    WIKI_STORAGE_BACKEND: str = "json"
    WIKI_JSON_FILE: str = "data/wiki.json"
    # Records (notes, cards and deletion tombstones) one workspace may hold.
    WIKI_MAX_ITEMS: int = 300_000
    # New workspaces one client address may create per hour.
    WIKI_WORKSPACES_PER_HOUR: int = 10
    # A deletion tombstone is kept this long (so a device that was offline
    # learns about it), then may be discarded to make room.
    WIKI_TOMBSTONE_DAYS: int = 90

    # Course content (/courses/*): reading is public, writing (import, edit,
    # delete) needs this key — exchanged for a session token like the editors.
    # Empty (the default) switches every write endpoint off: a key printed in
    # the source would be a key every reader of the repository holds.
    COURSE_ADMIN_KEY: str = ""
    COURSE_SESSION_HOURS: int = 12
    # A session token can be refreshed before it expires, but only this many
    # days after the login that started the chain; then the key is asked again.
    COURSE_SESSION_MAX_DAYS: int = 7
    # `GET /courses/{slug}/bundle` hands the whole course to the browser in one
    # response; that is fine for a small structured course (OPIc, ~250 KB) and
    # exactly what the refactor set out to stop for an 8 MB one. Above this
    # many bytes of markdown the endpoint refuses and points at the manifest.
    COURSE_BULK_MAX_BYTES: int = 2 * 1024 * 1024
    # One lesson's markdown. Vercel refuses request bodies over 4.5 MB anyway;
    # past this limit the API says so in words instead of a bare 413.
    COURSE_DOC_MAX_BYTES: int = 1024 * 1024
    # One uploaded file (image, PDF…) of a course.
    COURSE_ASSET_MAX_BYTES: int = 3 * 1024 * 1024
    # Wrong admin keys tolerated per client address, then per server, in this
    # many seconds before /courses/admin/verify answers 429.
    COURSE_LOGIN_FAILURES: int = 5
    COURSE_LOGIN_FAILURES_GLOBAL: int = 50
    COURSE_LOGIN_WINDOW_SECONDS: int = 300

    # AI features (/ai/*: tutor, flashcards, course drafting, OPIc scoring, NL→SQL…)
    # and the chat (/gemini/*) spend the same guarded model quota.
    # A kill switch: False stops every model call, the chat included.
    AI_ENABLED: bool = True
    # Who may use the AI features (the chat keeps its own, public, access):
    #   "admin"  — a course administrator only (COURSE_ADMIN_KEY session); the default,
    #   "code"   — anyone who enters AI_ACCESS_CODE (exchanged for a token), and admins,
    #   "public" — anyone; the rate limits and the daily budget below still apply.
    AI_ACCESS: str = "admin"
    AI_ACCESS_CODE: str = ""
    AI_SESSION_DAYS: int = 7
    # The default model key/alias used by the selected provider.
    AI_MODEL: str = "gemini-3.5-flash"
    # Models a caller may pick (header X-AI-Model / GET /ai/models). Empty = the
    # live list from the configured provider (text models only), refreshed every
    # AI_MODELS_TTL_SECONDS; a comma-separated list pins it. Pro models are for
    # administrators either way.
    AI_MODELS: str = ""
    AI_MODELS_TTL_SECONDS: int = 21600
    AI_TIMEOUT_SECONDS: int = 90
    # Requests per client address (administrators are exempt)…
    AI_RATE_PER_MINUTE: int = 12
    AI_RATE_PER_DAY: int = 200
    # …and for the whole deployment per UTC day, counted in the database so every
    # serverless instance shares it. Once either is spent every model call answers
    # 429 until midnight UTC.
    AI_DAILY_REQUESTS: int = 500
    AI_DAILY_TOKENS: int = 3_000_000


    # Testing
    TESTING: bool = False

    model_config = SettingsConfigDict(env_file=".env", extra="ignore", env_file_encoding="utf-8")


settings = Settings()


def selected_ai_provider() -> str:
    if settings.AI_PROVIDER == "auto":
        return "litellm" if settings.LITELLM_API_BASE else "gemini"
    return settings.AI_PROVIDER


def configured_hive_model_ids() -> list[str]:
    values = [settings.AI_HIVE_MODELS, settings.AI_MODELS]
    models = []
    for value in values:
        for item in str(value or "").split(","):
            model = item.strip()
            if model and "/" in model and model not in models:
                models.append(model)
    default = str(settings.AI_MODEL or "").strip()
    if default and "/" in default and default not in models:
        models.append(default)
    return models
