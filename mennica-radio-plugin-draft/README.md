# Mennica Radio

RuneLite plugin that displays public radio announcements from the MENNICA OSRS clan website in the local RuneLite chatbox.

## Features

- Displays radio-start, listener milestone, and radio-ended announcements.
- Uses RuneLite's local chat message API; it never types or sends messages as the player's character.
- Network polling is opt-in and disabled by default.
- Uses RuneLite's injected OkHttp client asynchronously.

## Setup

1. Install a Java 11 JDK and IntelliJ IDEA.
2. Open this directory as a Gradle project.
3. Set the MENNICA website base URL in the plugin configuration.
4. Enable **Enable radio announcements**.

The plugin requests `GET /api/radio/plugin/events?after=<event-id>` from the configured website every 15 seconds. The response format is:

```json
{"events":[{"id":1,"message":"Ktoś rozkręca imprezkę!"}]}
```

The server endpoint must be deployed before the plugin can receive announcements. The website URL and API behavior will be documented in the final Plugin Hub submission.

## Privacy

When enabled, the plugin makes HTTPS requests to the configured MENNICA website. The website receives the user's IP address as part of normal HTTPS networking. No RuneScape account credentials, character name, game state, or chat messages are sent. The feature is disabled by default.

## Status

Development draft. This directory is staged inside the MENNICA website repository because GitHub repository-creation access is not available in the connected workspace. Before Plugin Hub submission, these files must be moved unchanged (or copied) into a dedicated public repository.
