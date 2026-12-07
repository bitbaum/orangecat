/**
 * Journey review 2026-12-07, V3: "Test Loan", "Test Wallet" and "API test …"
 * were among the first cards on Discover. One title rule keeps them off; it
 * never looks at a price.
 */
import { isTestListingTitle, withoutTestListings } from '@/services/discover/quality';

describe('isTestListingTitle', () => {
  it.each([
    'Test Loan',
    'Test Wallet',
    'test',
    'TEST: checkout',
    'API test product 3',
    'api test',
    'Audit project 1783191071580',
    'E2E listing',
    'QA test event',
    'Testing 123',
    'asdf',
    'demo',
    '  test  ',
  ])('hides %j', title => {
    expect(isTestListingTitle(title)).toBe(true);
  });

  it.each([
    'Testament of a small farm',
    'Testing kits for the village school',
    'A test of courage: climbing club',
    'Auditorium seats for the choir',
    'Demo day for local makers',
    'Lightning wallet for a café',
    '',
    null,
    undefined,
  ])('keeps %j', title => {
    expect(isTestListingTitle(title)).toBe(false);
  });
});

describe('withoutTestListings', () => {
  it('drops only the test titles and keeps the order', () => {
    const hits = [{ title: 'Bike repair' }, { title: 'Test Loan' }, { title: 'Bread' }];
    expect(withoutTestListings(hits).map(h => h.title)).toEqual(['Bike repair', 'Bread']);
  });
});
