import { Controller, Get, Param } from '@nestjs/common';
import { dateOnlySchema, type ExchangeRatesDTO } from '@teresa/shared';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ExchangeRatesService } from './exchange-rates.service';

@Controller('exchange-rates')
export class ExchangeRatesController {
  constructor(private readonly exchangeRates: ExchangeRatesService) {}

  @Get(':date')
  findRatesPerEuro(
    @Param('date', new ZodValidationPipe(dateOnlySchema)) date: string,
  ): Promise<ExchangeRatesDTO> {
    return this.exchangeRates.findRatesPerEuro(date);
  }
}
