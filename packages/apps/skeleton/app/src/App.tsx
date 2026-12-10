import { useRef, useState } from 'react';
import { createBrowserRuntime } from '@sempods/app-sdk';
import {
  AppAccess,
  Notices,
  SempodsProvider,
  useAppState,
  useMessages,
  useSdkLocale,
} from '@sempods/app-sdk/react';
import {
  ActionButton,
  HeaderMenu,
  I18nProvider,
  ScreenDialog,
  replaceUrl,
  useNav,
} from '@sempods/app-ui';
import { NewVersionNotice } from './NewVersionNotice.tsx';
import { OverviewScreen } from './OverviewScreen.tsx';
import { inApp, places } from './places.ts';
import { app, runtimeOptions } from './sempods.generated.ts';
import { texts, uiLocale } from './texts.ts';

// One runtime for the app's lifetime, created outside rendering. Its return
// after a sign-in goes through the router, which then shows that address,
// always one in the app.
const runtime = createBrowserRuntime({
  ...runtimeOptions,
  replaceUrl: (url) => replaceUrl(inApp(url)),
});

// One UI language for the app's texts, the SDK components, the UI kit's
// controls and the page.
const { locale, language } = uiLocale(app.language, navigator.languages);
document.documentElement.lang = language;

// Vite hot replacement ends this module's runtime lifetime.
if (import.meta.hot) import.meta.hot.dispose(() => runtime.dispose());

// The app icon (public/favicon.svg), decorative next to the app's name.
const icon = <img src={`${app.basePath}favicon.svg`} alt="" className="size-7" />;

export default function App({
  registration,
}: {
  readonly registration: Promise<ServiceWorkerRegistration | undefined>;
}) {
  return (
    <SempodsProvider
      runtime={runtime}
      language={language}
      locale={locale}
      contextSelection="on-demand"
    >
      <I18nProvider locale={locale}>
        <NewVersionNotice registration={registration} />
        <Frame />
        {/* The SDK's one stack for app-wide notices and the access prompts,
            outside the page's flow; before sign-in it shows in the gate. */}
        <Notices />
      </I18nProvider>
    </SempodsProvider>
  );
}

// The app owns its layout: a header with the app's icon and name, its icon
// actions and a menu. AppAccess shows sign-in as a gate above the content
// while the app cannot work, outcomes as prompts in the Notices stack, and
// management of Pods and sharing as a dialog from the menu. An app that
// switches between contexts (lists) puts src/examples/ContextSwitch.tsx in
// place of the h1.
function Frame() {
  // The shown place of the app's address model (places.ts). Call it once,
  // here, and pass `nav` to the screens that link or switch.
  const nav = useNav(places);
  const [managing, setManaging] = useState(false);
  // The menu's button: closing Pods & sharing returns the focus there.
  const menu = useRef<HTMLButtonElement>(null);
  // `pod` is the active signed-in Pod; a remembered Pod after a sign-out has
  // none. `connections` includes remembered Pods, so the header stays.
  const { activeId, connections, pod } = useAppState();
  const { messages, language: shownLanguage } = useSdkLocale();
  const identity = app.localized[shownLanguage];
  const t = useMessages(texts);
  const header = connections.length > 0;
  const { place } = nav;
  const toStart = () => nav.go({ kind: 'start' }, { replace: true });
  return (
    <main className="mx-auto max-w-3xl p-4">
      {header && (
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            {icon}
            {identity.title}
          </h1>
          <div className="flex items-center gap-2">
            {/* The app's own icon actions go here, as
                <ActionButton variant="ghost" shape="round-sm" label="…">. */}
            <HeaderMenu
              ref={menu}
              label={t.menu}
              items={[
                {
                  label: messages.controls.dataAccess,
                  onSelect: () => setManaging(true),
                },
              ]}
            />
          </div>
        </header>
      )}
      {/* The overview reads the active Pod. Management lets the person
          switch Pods when more than one is connected. */}
      <AppAccess
        appName={identity.title}
        podView="selected"
        description={identity.description}
        icon={<img src={`${app.basePath}favicon.svg`} alt="" />}
        headingLevel={header ? 2 : 1}
        open={managing}
        onClose={() => setManaging(false)}
        focusTarget={menu}
      />
      {pod && <OverviewScreen key={activeId} nav={nav} />}
      {/* An explicit page once the person is signed in; a modal before that
          would cover the sign-in, and closing it would lose the link. */}
      {place.kind === 'not-found' && pod && (
        <ScreenDialog
          title={t.notFound}
          open
          onRequestClose={toStart}
        >
          <div className="grid gap-4">
            <p>{place.reason === 'invalid' ? t.invalidLink : t.notFoundText}</p>
            <ActionButton
              shape="pill"
              onPress={toStart}
            >
              {t.toStart}
            </ActionButton>
          </div>
        </ScreenDialog>
      )}
    </main>
  );
}
