import { api, kv } from 'sdk';
import { APP_URL, APP_NAME, ADMIN_CHAT_ID } from '../lib/config.js';

const openKeyboard = (url = APP_URL) => ({
  inline_keyboard: [
    [{ text: `🚀 Открыть ${APP_NAME}`, web_app: { url } }],
    [{ text: '💬 Оставить отзыв', callback_data: 'feedback' }],
  ],
});

export default async function (message) {
  const chatId = message.chat.id;
  const text = message.text ?? '';

  // Ждём отзыв от этого пользователя?
  const waiting = await kv.get(`fb:${chatId}`);
  if (waiting && !text.startsWith('/')) {
    await kv.delete(`fb:${chatId}`);
    await kv.set(`feedback:${chatId}:${message.message_id}`, {
      from: message.from?.username || message.from?.first_name || String(chatId),
      text: text || '(не текст)',
      date: message.date,
    });
    if (ADMIN_CHAT_ID) {
      try {
        await api.forwardMessage({ chat_id: ADMIN_CHAT_ID, from_chat_id: chatId, message_id: message.message_id });
      } catch (e) { /* админ ещё не писал боту — пропускаем */ }
    }
    await api.sendMessage({ chat_id: chatId, text: 'Спасибо! Отзыв получен 🙌', reply_markup: openKeyboard() });
    return;
  }

  if (text.startsWith('/start')) {
    // Кнопка «Открыть» слева от поля ввода
    try {
      await api.setChatMenuButton({
        chat_id: chatId,
        menu_button: { type: 'web_app', text: 'Открыть', web_app: { url: APP_URL } },
      });
    } catch (e) { /* не критично */ }

    await api.sendMessage({
      chat_id: chatId,
      text:
        `Привет! 👋\n\n${APP_NAME} — интерактивная 3D-подготовка к заданию №14 ЕГЭ по математике.\n\n` +
        'Крути фигуры, строй сечения, считай углы и расстояния, решай задачи с разбором по шагам.',
      reply_markup: openKeyboard(),
    });
    return;
  }

  if (text.startsWith('/lab')) {
    await api.sendMessage({ chat_id: chatId, text: '3D-лаборатория: выбери фигуру и построй любое сечение.', reply_markup: openKeyboard(APP_URL + '?tab=lab') });
    return;
  }

  if (text.startsWith('/ege')) {
    await api.sendMessage({ chat_id: chatId, text: 'Задачи формата №14 с проверкой ответа и решением.', reply_markup: openKeyboard(APP_URL + '?tab=ege') });
    return;
  }

  if (text.startsWith('/help')) {
    await api.sendMessage({
      chat_id: chatId,
      text: 'Команды:\n/start — открыть приложение\n/lab — 3D-лаборатория\n/ege — задачи ЕГЭ\n/feedback — оставить отзыв',
    });
    return;
  }

  if (text.startsWith('/feedback')) {
    await kv.set(`fb:${chatId}`, 1, { ttl: 3600 });
    await api.sendMessage({ chat_id: chatId, text: 'Напиши отзыв одним сообщением — я передам его автору.' });
    return;
  }

  await api.sendMessage({ chat_id: chatId, text: 'Всё самое интересное — в приложении 👇', reply_markup: openKeyboard() });
}
