import { fields, text } from '@sempods/client-sdk/edit';

const schema = 'https://schema.org/';

/** The overview and collection read the same notes. */
export const note = fields(
  {
    name: text(`${schema}name`, { language: null, trim: true }),
    text: text(`${schema}text`, { language: null, trim: true, optional: true }),
  },
  { type: `${schema}NoteDigitalDocument` },
);
