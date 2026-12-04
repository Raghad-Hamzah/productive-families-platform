import type { ISODateTimeString } from './common';

export type ConversationStatus =
  | 'open'
  | 'closed'
  | 'archived';

export type Conversation = {
  id: number;
  customer_id: number;
  store_id: number;
  order_id: number | null;
  status: ConversationStatus;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type ConversationMessageType = 'text';

export type ConversationMessage = {
  id: number;
  conversation_id: number;
  sender_id: number;
  body: string;
  message_type: ConversationMessageType;
  is_read: boolean;
  created_at: ISODateTimeString;
};