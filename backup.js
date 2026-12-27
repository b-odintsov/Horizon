// Rebuild each record using the versioned schema. Ignore unrecognised fields.
export function parseBackup(text) {
  const invalid = (message = 'Проверьте формат резервной копии.') => {
    throw new Error(message);
  };
  const record = value => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
    return value;
  };
  const list = (value, length) => {
    if (!Array.isArray(value) || (length !== undefined && value.length !== length)) invalid();
    return value;
  };
  const string = value => {
    if (typeof value !== 'string') invalid();
    return value;
  };
  const label = value => {
    if (!string(value).trim()) invalid('Укажите названия сфер, целей и задач.');
    return value;
  };
  const bool = value => {
    if (typeof value !== 'boolean') invalid();
    return value;
  };
  const demo = item => item.demo === undefined ? {} : { demo: bool(item.demo) };
  const number = value => {
    if (!Number.isFinite(value)) invalid('В копии есть некорректное число.');
    return value;
  };
  const quarter = value => {
    if (!Number.isInteger(value) || value < 0 || value > 3) invalid('Неизвестный квартал.');
    return value;
  };
  const year = value => {
    if (!Number.isInteger(value) || value < 1900 || value > 2200) invalid('Год должен быть от 1900 до 2200.');
    return value;
  };
  const amounts = (value, isPlan) => {
    let total = 0;
    for (const n of list(value, 4)) {
      if (number(n) < 0) invalid('План и результат не могут быть отрицательными.');
      total += n;
    }
    if (!Number.isFinite(total)) invalid('Сумма за год слишком велика.');
    if (isPlan && total === 0) invalid('У цели нет плана на год.');
    return value;
  };
  const records = (items, clean) => {
    const seen = new Set();
    return list(items).map(item => {
      const { id } = record(item);
      if (!/^[a-zA-Z0-9_-]+$/.test(string(id)) || id in Object.prototype || id === 'prototype')
        invalid('Некорректный идентификатор записи.');
      if (seen.has(id)) invalid('В копии есть повторяющиеся идентификаторы.');
      seen.add(id);
      return { id, ...clean(item) };
    });
  };

  let data;
  if (typeof text !== 'string') invalid();
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    invalid('Не удалось прочитать файл JSON.');
  }
  if (record(data).version !== 1) invalid('Эта версия резервной копии не поддерживается.');
  const areas = records(data.areas, ({ name, color, icon }) => {
    if (!/^#[a-fA-F0-9]{6}$/.test(string(color))) invalid('Некорректный цвет сферы.');
    if (!/^[A-Z][A-Za-z0-9]*$/.test(string(icon))) invalid('Некорректный значок сферы.');
    return { name: label(name), color, icon };
  });
  if (!areas.length) invalid('В копии нет сфер жизни.');
  const areaIds = new Set(areas.map(a => a.id));
  const years = {};
  for (const [key, value] of Object.entries(record(data.years))) {
    if (!/^\d{4}$/.test(key)) invalid('Некорректный год.');
    year(Number(key));
    const goals = records(record(value).goals, goal => {
      if (!areaIds.has(goal.area)) invalid('У цели указана неизвестная сфера.');
      return {
        title: label(goal.title), area: goal.area, unit: string(goal.unit),
        plan: amounts(goal.plan, true), actual: amounts(goal.actual, false),
        notes: string(goal.notes), ...demo(goal)
      };
    });
    const goalIds = new Set(goals.map(g => g.id));
    const tasks = records(value.tasks, task => ({
      q: quarter(task.q), title: label(task.title), done: bool(task.done), ...demo(task)
    }));
    const logs = records(value.logs, ({ goal, q, delta, note, at }) => {
      if (!goalIds.has(goal)) invalid('В истории есть запись без цели.');
      if (!Number.isFinite(new Date(number(at)).getTime())) invalid('Некорректная дата в истории.');
      return { goal, q: quarter(q), delta: number(delta), note: string(note), at };
    });
    years[key] = {
      goals, tasks, logs,
      focus: (list(value.focus).length === 4 ? [...value.focus,''] : list(value.focus, 5)).map(string),
      review: list(value.review, 5).map(string)
    };
  }
  return { version: 1, year: year(data.year), areas, years };
}
