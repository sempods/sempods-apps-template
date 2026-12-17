# Purpose and direction

The
[SDK vision](https://github.com/sempods/sempods-typescript/blob/main/docs/vision.md)
says that people should be able to build a small, useful app around their own
data without building another backend. This template makes the second and the
tenth app as cheap as the first. Vibe-coding is the standard way to use it: a
person describes what they need, the assistant builds a small slice, and they
try it and decide what comes next. Users do not need to identify as developers.

**The first result is something to try.** A person brings an idea in their
own language. A short prompt leads the assistant to create or reopen the
person's folder and show the first useful interaction on a phone-sized
screen. A preview with made-up examples can come before sign-in. Feedback
on that screen guides the next change. Setup, implementation and maintenance
belong to the assistant.

**Reusable data, replaceable apps.** An app can be a view, an editor or
both. A map, a dashboard or a public reading page may be all a person
needs. An assistant can maintain the records through MCP with its own
grant. App access, access for the writer and publication are separate.
A task, contact or event should remain useful when another app reads or
updates it.
Start from existing data and established vocabularies, such as schema.org,
and keep the subject identities, meanings, language choices and status values
compatible. Add a documented extension only where an existing vocabulary
cannot express the need. Preserve fields the app does not use. A different
screen is not a reason to create a different kind of task or a duplicate
contact: app-specific silos would defeat the purpose of keeping data in a Pod.

**Describe what is known.** Every app publishes its own data contract.
Existing shapes, provider documentation, RDFS or ontology statements and
observed records can inform it. How Pods describe people, apps, contexts
and grants is still evolving. Record the source of each assumption and
check it before writing. App shapes alone confer no rights.

**Shared data needs an explicit agreement.** Several people using the same
frontend with their own Pods is different from several people changing the
same context. Clarify that distinction and the allowed readers and writers
before building. Context grants are the current data boundary; frontend
validation and hidden buttons do not enforce per-app schemas or business
roles against other clients. Do not promise such enforcement until the Pod
supports it. Read sources, destinations for new records, and the context of
edits to existing records are separate decisions that shape the screen.

**Browser apps today.** The current builder makes single-page apps for
individual sign-in and delegated access, plus anonymous public readers.
People can collaborate within the rights the Pod grants. An app acting
under its own identity without a signed-in person would need a separate
two-legged backend. That is a future direction outside the current starter.

**Your own apps repository.** One person or team keeps all of their small
sempods apps in one repository, created from the starter. The one-time work
happens once: instructions for the coding assistant, tooling, checks, hosting
and one domain. After that, a new app is a folder and a conversation: describe
the idea, let the assistant build it with the SDK, try it on your Pod.

**Playground and foundation.** This template is everyone's personal
playground for coding apps quickly: short user introductions, starter prompts,
setup, agent instructions and skill entry points for creating, changing and
publishing small apps. The TypeScript SDK is the more deliberate foundation:
public APIs, contracts, technical guides and examples from which demanding apps,
modules and services are built, where the implementation needs some thought
first. Vibe-coding works there too, including its single-app AI app-builder
guide, but the project is set up more by hand. The template consumes the SDK's
contracts and pinned documentation rather than copying their explanations; the
SDK keeps its single-app guidance and points to this template as the quick
start for personal apps.

**Same app, either way.** A single app built with the SDK's
[quickstart](https://github.com/sempods/sempods-typescript/blob/main/docs/quickstart.md)
remains a first-class path. Each app in this repository has the quickstart's
layout, so it can move into its own repository and back. The repository only
adds what several apps share: a manifest, an overview page, one site build and
shared instructions.

**One repository, one trust boundary.** Apps of one repository trust each
other's JavaScript. Deployed under one site, they share a browser security
boundary
([deployment guide](https://github.com/sempods/sempods-typescript/blob/main/docs/deployment.md)).
Apps of different people never share a site: at an event, every participant
creates their own repository, not a folder in a shared one.

**Two readers, two entrances.** The README answers "What can I make?", "What do
I need?" and "What do I tell my assistant?" in a few short paragraphs with a
copyable prompt. Linked user guides explain the next action in plain language.
AGENTS.md routes the assistant to the complete workflow, app decisions and
pinned SDK references; skill entries point to that same workflow. Users should
not need to read an API guide or an agent manual to begin.

**Instructions are the product.** The value of this template lies in its agent
instructions and in a few deterministic scripts. Scripts own what must be right
(base paths, callback routes, identity configuration, the shared SDK version);
the assistant owns the conversation and the app itself. Instructions that change
with the SDK come from the reference the installed SDK package ships at its own
version, not from copied text that drifts.

**Default UI first.** Apps start with the SDK's default access UI (`AppAccess`)
and components; the app owns its layout around them.
Ordinary visual and domain-specific customization is welcome. When an app needs
to recreate authentication, recovery or other SDK responsibilities, record an
SDK finding rather than adding a parallel implementation.

**PWA by default.** Generated production apps include the manifest, icons and
scoped worker configuration needed for installation. Each app can opt out. An
offline shell is not offline editing; sign-in, update behavior and
installed-device support keep the SDK's documented constraints and evidence
requirements.

**One app builder to keep current.** The assistant checks the base before
new work and explains relevant stable releases as one choice. The owner
can decline and continue. Installed references govern implementation.
An upgrade should preserve the owner's decisions and reveal which previous
workarounds the release can now replace.

**Success** means that someone with a Pod and a coding assistant goes from
creating their repository to a first working app on their Pod in one session, and adds the
next app with one prompt. The user can follow the short introduction, see what
was tested and retain control over real data and publication. The reference is
a small app built from one short prompt, with time and friction recorded.

**Not goals:** a framework or runtime of its own, a backend, shared hosting for
several people, AI features by default, or a second home for SDK documentation.

This is direction, not a feature checklist. Issues hold the steps and open
decisions.
