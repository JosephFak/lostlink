# LostLink

A private lost-and-found desk. Describe an item, answer a follow-up if needed, and open the original report behind each possible match. The board starts with nine fictional reports. Six have illustrative sample photographs. New listings are visible to members with Site access. Searches and past private reports remain personal.

## Run it

Use Node 22.13+ (tested on 24.22), npm and Python 3 for the source archive.

    npm ci
    npm run build
    npm start

Open http://127.0.0.1:5173. The local server stores accounts, sessions and desk data in .data/lostlink.sqlite. The hosted Worker uses D1. The same request handlers and retrieval code run in both environments.

## Two-minute demo

1. On Found board choose **Try a sample search**. Both tote reports fit, so the desk asks for another detail.
2. Enter **navy with cream handles**. Open **View source report**. LL-1042 was found on the library steps and records a stitched sun.
3. Refresh and open **My searches**. Both messages and the source evidence are saved.
4. Search **purple violin** for a no-match. Add a find with a distinctive name and description, then search again. For example, use **Blue wool scarf**, **Library steps**, and **Blue wool scarf with a hand-sewn patch**.
5. Use category filters, change sort order, inspect a record or download this source from the footer.

## Backend

GET /api/reports returns the synthetic corpus plus the shared listings and the caller’s older private reports. POST /api/reports validates item name, category, date, location and description. GET /api/cases lists the caller's saved searches. POST /api/search accepts a query and optional caseId and revision. A follow-up appends to a clarification case. An atomic revision check rejects concurrent stale changes. Search requests never accept an owner ID from the browser. The local web server uses Node SQLite and the hosted build uses D1. Both resolve the signed-in LostLink account from its session cookie.

Records are keyed by owner, kind and ID. The database stores source snapshots, input turns, revision numbers, results, source IDs, engine and elapsed processing time. The engine scans this small corpus per request. Use a proper indexed, paginated repository for a larger intake. The member board shows usernames and listing photos. Account identifiers and private messages are excluded from board and search responses.

## Retrieval and generation

The default engine normalizes synonyms, scores item type, title, place and description evidence, handles simple negative colors, and gates weak or tied results. It constructs a structured answer from original quotes. It runs without model credentials. It does not infer ownership or decide a claim.

To exercise optional model synthesis locally, set OPENAI_API_KEY in the server environment and optionally OPENAI_MODEL. A match can trigger two outbound calls carrying the query and candidate information. The first requests a bounded report lookup. The application validates the ID, executes it and returns the tool output. The second requests a strict JSON source selection. A verbatim quote and matching ID are required to accept it. Timeouts or unsupported output preserve the retrieval answer. The model path was validated with controlled provider responses; live provider quality and cost were not measured. The private website uses default keyless matching.

## Engineering demos and checks

    npm test
    npm run eval
    node tests/evaluate.js challenge
    npm run demo:mcp
    npm run demo:graph -- "olive headset"

The MCP demo starts a real stdio server, discovers its two tools, searches and retrieves a source. The MCP server exposes the synthetic catalog only. The LangGraph runner uses this client to retrieve and conditionally verify evidence through a second tool. It runs locally. To trace the graph to your LangSmith project, explicitly enable LANGSMITH_TRACING and provide LANGSMITH_API_KEY and LANGSMITH_PROJECT in the local environment. This sends the graph inputs and outputs to that project. No remote tracing was enabled during delivery.

The website uses the smaller shared search engine directly. Its structured case traces are stored with each search. The graph demo demonstrates orchestration separately.

## Evaluation

The 28 authored cases cover synonyms, source selection, ambiguity and missing items. Title-token matching got 13/28, and the final retrieval rules got 28/28. A second 12-case set exposed five failures, including a music instrument confused by location evidence and a negated color. Before repair the engine got 7/12. After repair it got 12/12 on that same set. These are development fixtures with nine seed reports. Further blind testing with real wording and larger inventories remains necessary. Open docs/evaluation.json, docs/challenge-before.json and docs/challenge.json for per-query results and source checks.

## Deployment and continuation

HANDOFF.md records the Site identity, decisions, data model, project map, verification commands, and public-launch work. The hosted build is an ES module Worker with the DB binding and the tracked schema migration. All browser assets and the portable source download are packaged at build time. No personal data, credentials or local database are packaged.

## Profiles, photos and pickup messages

Choose a unique username at registration with your email and LostLink password. Usernames are case-insensitive. Older accounts choose an available username after signing in. **Report a find** publishes to members who can access the desk. Choose an optional JPEG, PNG or WebP (up to 12 MB). The browser resizes and re-encodes it as JPEG before saving the listing and image in a single database insert. Owners can replace a photo from their listing. Older private reports require an explicit share action.

Open **Contact finder** on another member’s listing or search result. The first message starts a conversation for that listing and that seeker. Either participant can reply in **Inbox**. The inbox refreshes every eight seconds while visible. Fictional samples have no recipient.

For a two-account walkthrough, open the same server in two independent browser profiles and register a separate email and LostLink password in each. Choose distinct usernames, publish a find in one profile, and contact the finder from the other.

## Account access

Register or sign in at /signin.html. Signup requires a unique username and shows a randomly generated recovery key once. Save it in a password manager. Use Forgot password with that key to choose a new password. A successful reset rotates the key and ends previous sessions. Members from the email-code release receive a key when they next authenticate with their password if they have none.

## Deploy on Render Free

Follow [the deployment guide](docs/render.md). The Blueprint runs the web service on Render Free and persists all user data, including photos, in a Turso Free database through libSQL. The two required secret settings are TURSO_DATABASE_URL and TURSO_AUTH_TOKEN. Local development still supports SQLite on disk. The hosted setup requires no email provider.
