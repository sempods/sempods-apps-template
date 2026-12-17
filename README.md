# Build your own sempods apps

What would you like to see when you open your phone? A shopping list you
can tick off with one hand, a map of your trips, or a page of stories you
publish by chatting with your AI? Describe it in your own words. You can
start without writing code or setting up a Pod.

## Copy one prompt

Open an AI coding assistant that can read links, edit files and run commands
on your computer. Paste one of these prompts and replace the idea with yours.

**English**

```text
Help me build a sempods app. I want to see which plants need water today.
Follow https://raw.githubusercontent.com/sempods/sempods-apps-template/main/START.md
```

**Deutsch**

```text
Hilf mir, eine sempods-App zu bauen. Ich möchte sehen, welche Pflanzen heute Wasser brauchen.
Folge https://raw.githubusercontent.com/sempods/sempods-apps-template/main/START.md
```

Your assistant sets up your own apps folder and shows you a first version
with sample data. Try it and say what to change, for example “Group them by
room. I don't know their names.” If your assistant can't open the link,
give it the [start instructions](START.md). Already have a sempods apps
folder? Open it in your assistant and describe your next change there.

## What you can do

- **Use your data in different apps.** A [sempods](https://www.sempods.org/)
  Pod is where you keep data and decide who can use it. You can edit records
  in an app or let your assistant maintain them while the app just shows them.
- **Take it with you.** Apps run in a browser and can be installed from
  your published site on supported phones. After the first online visit the
  screen can start offline. Signing in, loading Pod data and saving need a connection.
- **Share when you're ready.** Publish your apps on one site with a page
  for each. The descriptions and screenshots can be used in a marketplace.
  Listing in a store is a separate step. Sharing a link gives nobody extra
  access to your Pod.

Each person can sign in for themselves. People can also work on shared
lists when their Pod allows it. A service that works in the background or
enforces team roles needs a separate backend, outside this builder today.

## Working on the builder

This repository develops [the builder](packages/apps) and
[its creator](packages/create-apps). See the [vision](docs/vision.md)
and [contribution guide](CONTRIBUTING.md).

## Licence

Original material in this repository is [MIT-0](LICENSE). The SDK packages,
including the documentation and examples they ship, keep their own licences:
Apache-2.0 for code and CC BY 4.0 for documentation. Code adapted from SDK
examples keeps its Apache-2.0 notice.
