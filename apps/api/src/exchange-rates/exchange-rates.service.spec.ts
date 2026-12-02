import { Prisma } from '@db';
import { ExchangeRatesService } from './exchange-rates.service';

function row(currency: string, rate: number) {
  return { date: new Date(), currency, rate: new Prisma.Decimal(rate) };
}

describe('ExchangeRatesService.findRatesPerEuro', () => {
  it('answers from the cache when the day is stored', async () => {
    const repository = {
      findExchangeRates: jest
        .fn()
        .mockResolvedValue([row('EUR', 1), row('HUF', 400)]),
    };
    const ecb = { fetchEcbRates: jest.fn() };
    const service = new ExchangeRatesService(repository as any, ecb as any);

    await expect(service.findRatesPerEuro('2026-01-05')).resolves.toEqual({
      date: '2026-01-05',
      perEuro: { EUR: 1, HUF: 400 },
    });
    expect(ecb.fetchEcbRates).not.toHaveBeenCalled();
  });

  it('fetches and stores a day it has not seen', async () => {
    const repository = {
      findExchangeRates: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([row('EUR', 1), row('USD', 1.25)]),
      createExchangeRates: jest.fn(),
    };
    const ecb = {
      fetchEcbRates: jest.fn().mockResolvedValue({
        date: '2026-01-02',
        rates: { EUR: 1, USD: 1.25 },
      }),
    };
    const service = new ExchangeRatesService(repository as any, ecb as any);

    const result = await service.findRatesPerEuro('2026-01-04');

    expect(repository.createExchangeRates).toHaveBeenCalledWith('2026-01-04', {
      EUR: 1,
      USD: 1.25,
    });
    expect(result.perEuro).toEqual({ EUR: 1, USD: 1.25 });
  });

  it('uses today for a future date', async () => {
    const repository = {
      findExchangeRates: jest.fn().mockResolvedValue([row('EUR', 1)]),
    };
    const service = new ExchangeRatesService(repository as any, {} as any);

    const result = await service.findRatesPerEuro('2999-01-01');

    expect(result.date).not.toBe('2999-01-01');
  });
});
