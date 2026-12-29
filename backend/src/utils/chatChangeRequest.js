const PREFIX = '[Change Requested]';

/**
 * A SourceNow "Request changes" note is stored as a system message, but the customer typed it,
 * so chat screens receive it as the customer's own message. Applied when serializing, which
 * also covers notes saved before this existed. `message` must already be decrypted.
 */
export const presentChatSender = (senderType, message) =>
    senderType === 'system' && typeof message === 'string' && message.startsWith(PREFIX)
        ? { senderType: 'customer', message: message.slice(PREFIX.length).trim(), kind: 'change_request' }
        : { senderType, message };
