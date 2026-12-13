# __APP_TITLE__: development notes

Your assistant keeps these notes up to date so the next session can continue.

## Idea

What the app is for and its first useful interaction.

## Design

Purpose and who uses it, the theme and how the icon was chosen, with later
changes the owner asked for.

## Data

Who maintains the records and how? Link the published writer's guide if there is one.
Who uses their own data or shared data? Who can read, write and delete,
and which limits can the Pod enforce? Which contexts does the app read,
and does it show them together or as separate lists? Where do new records
go, and which context does an edit update? What does deletion mean for
other apps using the same records?
If existing data was inspected, the agreed Pod, contexts and read scope;
otherwise, what remains unknown. No credentials or private sample values.
Test Pod and dedicated development context for a live trial.

## Vocabulary

Why these types and properties: the existing data or standard vocabulary
they follow, the reason for any custom extension and how subject identities
and unknown fields survive other apps' edits. The data contract in `data/`
states the terms themselves. For an app built on another app's data, its
`app.jsonld` address and contract version. A planned model the code does not
store yet. Which mappings were observed through optional MCP inspection or a
supplied example, and which are assumptions still to verify.

## Decisions

Choices the owner made, with the date.

## Tested

What was tried, where and what still needs testing. For an MCP trial, include
the app's access, content-check result, reader refresh and fixture cleanup.
