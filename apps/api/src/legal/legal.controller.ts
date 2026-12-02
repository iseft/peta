import { Controller, Get, Header } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { AppConfigService } from '../app-config/app-config.service';
import { renderDeleteAccount, renderPrivacyPolicy } from './legal-pages';

@Controller('legal')
export class LegalController {
  constructor(private readonly config: AppConfigService) {}

  @Public()
  @Get('privacy')
  @Header('Content-Type', 'text/html; charset=utf-8')
  getPrivacyPolicy(): string {
    return renderPrivacyPolicy(this.config.supportEmail);
  }

  @Public()
  @Get('delete-account')
  @Header('Content-Type', 'text/html; charset=utf-8')
  getDeleteAccount(): string {
    return renderDeleteAccount(this.config.supportEmail);
  }
}
