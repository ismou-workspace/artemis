# Artemis

An assistant to talk with: it answers with the model administrators choose (GLM 5.3 Flash, Mistral 5, GPT-5.6 Luna, Claude), searches the web, works on a computer of each person's own and remembers them, and transcribes dictation. An app of [Ismou](https://github.com/ismou-workspace/core): see [`docs/artemis.md`](docs/artemis.md), and the platform's documentation in [the SDK](https://github.com/ismou-workspace/sdk/tree/main/docs).

## Install

In Ismou › Admin › Marketplace, add this repository (`https://github.com/ismou-workspace/artemis`) and install Artemis. Or run it on a server of its own, `ghcr.io/ismou-workspace/artemis` (`PUBLIC_URL`, `CORE_URL`, a volume on `/data`), and enroll it from its address in Admin › Applications. Then, in Artemis › Settings, administrators add its providers with their keys, and choose who does each feature: a model provider (Melious, Mistral AI, Anthropic or OpenAI: at least one, to answer), a [Dormice](https://github.com/BitMiracle-AI/Dormice) server for computers and skills, Brave Search or Exa for web search, Brave Search for pictures and products, OpenAI to draw pictures and to write dictation as it is spoken (Melious writes it once recorded).

## Develop

Node 26 and pnpm 11, and [the core](https://github.com/ismou-workspace/core) running with its own `pnpm dev`.

```sh
pnpm install
pnpm dev   # http://localhost:5179, proxying its API on 4600
```

Open it: it offers to enroll it in the core. Then:

```sh
pnpm lint && pnpm typecheck && pnpm test
pnpm build && pnpm package   # dist/: its marketplace bundle and package file
```

## Release

Set the version in `ismou-app.json`, commit, then tag it (`v0.2.0`) and push the tag: its workflow attaches the bundle to a GitHub release, names it in `ismou-app.json` on `main` and publishes `ghcr.io/ismou-workspace/artemis`.

`sdk-refresh.yml` takes the platform's packages released within the catalog's ranges by itself (hourly): it raises the patch version (`ismou-app.json`), tags it and releases it, as a tag would; cores with automatic updates on install it by themselves. A release out of a range (`0.6.0` for `^0.5.0`) is a deliberate edit of `pnpm-workspace.yaml`'s catalog.

## License

[MIT](LICENSE)
