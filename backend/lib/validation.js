const { z } = require('zod');

const idSchema = z.string().regex(/^[1-9]\d{0,19}$/);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
});

function parseId(value) {
  return idSchema.safeParse(String(value));
}

function normalizeDate(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

module.exports = { dateSchema, idSchema, normalizeDate, parseId };
