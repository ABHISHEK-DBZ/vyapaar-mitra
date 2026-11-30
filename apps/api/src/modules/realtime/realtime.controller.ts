import { Controller, Query, Req, Sse, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { AuthedRequest, GuestSessionGuard, MerchantAuthGuard } from '../../common/auth.guard';
import { RealtimeService } from '../../common/realtime.service';

@ApiTags('Real-Time Streams (SSE)')
@Controller('realtime')
export class RealtimeController {
  constructor(private readonly realtime: RealtimeService) {}

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @Sse('merchant/stream')
  merchantStream(@Req() req: AuthedRequest, @Query('outletId') outletId?: string): Observable<MessageEvent> {
    return this.realtime.subscribeMerchant(req.merchant!.tenantId, outletId);
  }

  @UseGuards(GuestSessionGuard)
  @Sse('guest/stream')
  guestStream(@Req() req: AuthedRequest): Observable<MessageEvent> {
    return this.realtime.subscribeGuest(req.guest!.tenantId, req.guest!.guestSessionId);
  }
}
