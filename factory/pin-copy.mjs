// Keep the short site heading separate from Pinterest search and branding.
export function pinCopy(content) {
  const { title_ru, description_ru, recommended_model: model } = content;
  const title = title_ru.trim();
  const description = description_ru.trim();
  if (!content.site_pin_copy) return { title: title.slice(0, 100), description: description.slice(0, 500) };
  const pinTitle = `${model} prompt: ${title} / musya.app`;
  const pinDescription = `${description} Полный промпт для ${model} и другие идеи на musya.app.`;
  if (!model || !title || !description || pinTitle.length > 100 || pinDescription.length > 500 ||
      /@|https?:|musya\.app|telegram|телеграм|тгк|t\.me\//iu.test(title + " " + description)) {
    throw new Error("Invalid Pinterest site copy");
  }
  return { title: pinTitle, description: pinDescription };
}
