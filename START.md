# Help someone build their first sempods app

Follow this when someone brings an app idea. Work in their language. Carry
their idea and any decisions through setup. If they gave no idea, ask what
they want to see or do when they open the app. A sentence is enough.

1. **Find their apps folder.** Check the current directory and project root.
   An existing apps repository has `apps.json`, `.sempods-baseline.json`
   and `AGENTS.md`. Continue there at step 3. If the project looks partly
   set up, check with the owner before starting another copy. This template's
   source and `packages/apps/starter/` are never the owner's workspace.
2. **For a new collection**, choose a safe, empty location outside any other
   repository. Tell the owner where their apps will live. In the parent
   folder run `pnpm create @sempods/apps my-sempods-apps` with that unused
   folder name. The published creator writes the starter and initializes Git.
   Never clone the template as the app or replace existing work.

   Handle prerequisites yourself. Check Git, Node.js and pnpm first. Use an
   existing version manager, and check the published requirements with
   `npm view @sempods/apps@latest engines` if needed. Ask before changing
   system-wide tools. If you need the person to act, explain the reason and
   give them one concrete step, then pick up where you stopped.
3. **Continue in the owner's folder** in this conversation. Read its
   `AGENTS.md` and `INIT.md`, follow their setup and installed app workflow,
   and keep the original request. If your workspace cannot switch folders,
   give the exact folder and a ready-to-paste message with the idea and
   decisions for the next session. Use the instructions that came with that
   repository, even when a newer release exists.
4. **Give them something to try.** Propose one useful phone screen and ask
   only about choices that affect its use or who may see or change data.
   Start with made-up examples. Show the working screen, local link and one
   thing to try. Apply their feedback. A Pod account, GitHub and hosting
   can wait. Keep passwords in the browser. Ask before accessing personal
   data, sharing anything or publishing.
