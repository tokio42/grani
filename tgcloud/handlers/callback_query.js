import { api, kv } from 'sdk';

export default async function (query) {
  await api.answerCallbackQuery({ callback_query_id: query.id });
  const chatId = query.message?.chat.id ?? query.from.id;

  if (query.data === 'feedback') {
    await kv.set(`fb:${chatId}`, 1, { ttl: 3600 });
    await api.sendMessage({ chat_id: chatId, text: 'Напиши отзыв одним сообщением — я передам его автору.' });
  }
}
