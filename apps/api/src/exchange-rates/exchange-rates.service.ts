import { Injectable } from '@nestjs/common';
import { todayDateOnly, type ExchangeRatesDTO } from '@teresa/shared';
import { EcbRatesClient } from './ecb-rates.client';
import { ExchangeRatesRepository } from './exchange-rates.repository';

@Injectable()
export class ExchangeRatesService {
  constructor(
    private readonly exchangeRates: ExchangeRatesRepository,
    private readonly ecb: EcbRatesClient,
  ) {}

  // Every rate for a day at once, so the server learns which days the app
  // needs but not which currencies (ADR 0004). A future date, such as a Budget
  // Item starting next month, takes today's rates.
  async findRatesPerEuro(date: string): Promise<ExchangeRatesDTO> {
    const today = todayDateOnly();
    const day = date > today ? today : date;

    let rows = await this.exchangeRates.findExchangeRates(day);
    if (rows.length === 0) {
      const { rates } = await this.ecb.fetchEcbRates(day);
      await this.exchangeRates.createExchangeRates(day, rates);
      rows = await this.exchangeRates.findExchangeRates(day);
    }
    return {
      date: day,
      perEuro: Object.fromEntries(
        rows.map((row) => [row.currency, row.rate.toNumber()]),
      ),
    };
  }
}
