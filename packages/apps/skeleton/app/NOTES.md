# __APP_TITLE__: development notes

Keep this short and current in the owner's language. Replace the prompts
as decisions are made. Keep private data and credentials out.

## Current state

What works today, how to try it (local link and preview command), the
builder and SDK versions checked, the latest feedback and the next open
decision. Link to longer history and migration notes when needed.

## Idea

What the person wants to see or do first in their own words.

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
For a live trial, how to select the dedicated test area safely.
For a reader, how the data is maintained and what is public.

## Vocabulary

Why these types and properties: the existing data or standard vocabulary
they follow, the reason for any custom extension and how subject identities
and unknown fields survive other apps' edits. The data contract in `data/`
states the terms themselves. For an app built on another app's data, its
`app.jsonld` address and contract version. A planned model the code does not
store yet. Which mappings were observed through optional MCP inspection or a
supplied example, and which are assumptions still to verify. Which hints,
shapes or provider rules apply, how “me” is identified, what missing values
mean and any differences between the model and observed data.

## Decisions

Choices the owner made, with the date. Mark superseded decisions. For a
local workaround, record the missing behavior and how to verify a future
replacement before removing it.

## Tested

What was tried, where and what still needs testing. Separate automated
checks, synthetic preview (size and failure cases), owner feedback, real
Pod and installed-device checks. For an MCP trial, include
the app's access, content-check result, reader refresh and fixture cleanup.
