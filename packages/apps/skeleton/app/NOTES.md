# __APP_TITLE__: development notes

Your assistant keeps these notes up to date so the next session can continue.

## Idea

What the app is for and its first useful interaction.

## Design

Purpose and who uses it, the theme and how the icon was chosen, with later
changes the owner asked for.

## Data

Does this app, an assistant through MCP or another app maintain the records?
Will it just show existing data that nobody needs to change? For an assistant-maintained
reader, where is the published maintenance guide?
Who uses their own data or shared data? Who can read, write and delete,
and which limits can the Pod enforce? Which contexts does the app read,
and does it show them together or as separate lists? Where do new records
go, and which context does an edit update? What does deletion mean for
other apps using the same records?
If existing data was inspected, the agreed Pod, contexts and read scope;
otherwise, what remains unknown. No credentials or private sample values.
For a live trial, record the test Pod and dedicated development context.

## Vocabulary

Existing data or standard vocabulary it follows, types and properties (full
IRIs), text languages and status values. How subject identities and unknown
fields survive other apps' edits; the reason for any custom extension.
Which mappings were observed through optional MCP inspection or a supplied
example, and which are assumptions still to verify.

## Decisions

Choices the owner made, with the date.

## Tested

What was tried, against which Pod and contexts, and what is still untested.
For an MCP trial, include the app's own access, content-check result, what
changed on returning to the reader and whether the synthetic data was removed.
