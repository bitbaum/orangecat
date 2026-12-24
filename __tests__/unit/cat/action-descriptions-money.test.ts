/** The card that asks "do it?" names the amount and the currency it will store. */
import { CAT_ACTIONS } from '@/config/cat-actions';
import { generateActionDescription } from '@/services/cat/action-descriptions';

const card = (id: string, params: Record<string, unknown>) =>
  generateActionDescription(CAT_ACTIONS[id], params);

it.each([
  [
    'create_product',
    { title: 'Ebook', price: 20, currency: 'CHF' },
    'Create product "Ebook" for 20 CHF',
  ],
  [
    'create_product',
    { title: 'Ebook', price: 20 },
    'Create product "Ebook" for 20 in your own currency',
  ],
  ['create_product', { title: 'Ebook', price_btc: 0.001 }, 'Create product "Ebook" for 0.001 BTC'],
  [
    'create_loan',
    { title: 'Oven', amount: 500, currency: 'EUR', publish: true },
    'Create loan request "Oven" for 500 EUR and publish it',
  ],
  ['create_project', { title: 'Book' }, 'Create project "Book"'],
  [
    'update_entity',
    { entity_type: 'product', updates: { price: 25, cover_image_url: null } },
    'Change price to 25, cover image url to empty on your product',
  ],
])('%s', (id, params, words) => {
  expect(card(id, params)).toBe(words);
});
