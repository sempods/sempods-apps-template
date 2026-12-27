import { SdkLocaleProvider, useMessages, useSdkLocale } from '@sempods/app-sdk/react';
import { I18nProvider } from '@sempods/app-ui';
import { app } from '../sempods.generated.ts';
import { uiLocale } from '../texts.ts';
import { DemoNotes } from './Notes.tsx';
import { demoAddress, pod } from './pod.ts';

const copy = {
  en: {
    demo: 'Local demo',
    reset: 'Reset',
    notice: 'Edits are simulated. Reset or reload to restore the examples.',
  },
  de: {
    demo: 'Lokale Demo',
    reset: 'Zurücksetzen',
    notice: 'Änderungen sind simuliert. Zurücksetzen oder Neuladen stellt die Beispiele wieder her.',
  },
};

const { language, locale } = uiLocale(app.language, navigator.languages);
document.documentElement.lang = language;

export function Demo() {
  return (
    <SdkLocaleProvider language={language} locale={locale}>
      <I18nProvider locale={locale}>
        <Preview />
      </I18nProvider>
    </SdkLocaleProvider>
  );
}

function Preview() {
  const local = useMessages(copy);
  const { language } = useSdkLocale();
  return (
    <main className="mx-auto grid max-w-3xl gap-4 p-4">
      <h1 className="flex items-center gap-2 text-2xl font-semibold">
        <img src={app.basePath + 'favicon.svg'} alt="" className="size-7" />
        {app.localized[language].title}
      </h1>
      <aside className="rounded-(--sempods-radius) border border-(--sempods-line) px-4 pb-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{local.demo}</strong>
          <a className="py-3 underline underline-offset-4" href={demoAddress(app.basePath)}>{local.reset}</a>
        </div>
        <p>{local.notice}</p>
      </aside>
      <DemoNotes pod={pod} />
    </main>
  );
}
