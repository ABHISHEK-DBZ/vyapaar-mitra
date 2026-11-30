import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma.service';
import { AuthedRequest, GuestSessionGuard, MerchantAuthGuard, RequirePermission, VoiceAuthGuard } from '../../common/auth.guard';
import { AiService } from './ai.service';
import { SttRouterService } from './stt-router';
import { TtsRouterService } from './tts-router';
import { sharedResilience } from './provider-resilience';
import { LANGUAGE_REGISTRY } from '@vyapaarmitra/i18n';

@ApiTags('AI Agents (Mitra AI & Vyapaar AI)')
@Controller()
export class AiController {
  constructor(
    private readonly aiService: AiService,
    private readonly sttRouter: SttRouterService,
    private readonly ttsRouter: TtsRouterService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('ai/languages')
  listLanguages() {
    return {
      languages: LANGUAGE_REGISTRY,
      voicePrivacyNote: 'Raw microphone audio is processed transiently for transcription and is not stored on VyapaarMitra servers by default.',
    };
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @RequirePermission('ai:read')
  @Get('ai/providers/status')
  getProviderStatus() {
    return sharedResilience.getStatus();
  }

  @UseGuards(VoiceAuthGuard)
  @Post('voice/tts')
  async synthesizeSpeech(@Body() body: { text: string; language?: string }) {
    if (!body?.text?.trim()) {
      throw new BadRequestException({ code: 'TEXT_REQUIRED', message: 'Text is required for speech synthesis.' });
    }
    if (body.text.length > 2000) {
      throw new BadRequestException({ code: 'TEXT_TOO_LONG', message: 'Text exceeds the 2000 character limit.' });
    }
    return this.ttsRouter.synthesize(body.text, body.language || 'en-IN');
  }

  @UseGuards(VoiceAuthGuard)
  @Post('voice/transcribe')
  async transcribeAudio(@Body() body: { audioBase64: string; mode?: 'transcribe' | 'codemix'; languageCode?: string }) {
    if (!body?.audioBase64) {
      throw new BadRequestException({ code: 'AUDIO_REQUIRED', message: 'WAV/PCM audioBase64 is required.' });
    }
    if (body.audioBase64.length > 4_000_000) {
      throw new BadRequestException({ code: 'AUDIO_TOO_LARGE', message: 'Audio exceeds the 3 MB limit.' });
    }
    const wavBuf = Buffer.from(body.audioBase64, 'base64');
    return this.sttRouter.transcribeWav(wavBuf, { mode: body.mode ?? 'codemix', languageCode: body.languageCode ?? 'unknown' });
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @RequirePermission('ai:read')
  @Post('voice/ab-test')
  async abTestAudio(@Body() body: { audioBase64: string }) {
    if (!body?.audioBase64) {
      throw new BadRequestException({ code: 'AUDIO_REQUIRED', message: 'WAV audioBase64 is required.' });
    }
    const wavBuf = Buffer.from(body.audioBase64, 'base64');
    const [sarvamResult, groqResult] = await Promise.allSettled([
      this.sttRouter.transcribeWav(wavBuf, { mode: 'codemix', languageCode: 'unknown' }),
      this.sttRouter.transcribeWav(wavBuf, { forceFailPrimary: true }),
    ]);
    return {
      sarvam: sarvamResult.status === 'fulfilled' ? sarvamResult.value : { error: sarvamResult.reason?.message },
      groqFallback: groqResult.status === 'fulfilled' ? groqResult.value : { error: groqResult.reason?.message },
    };
  }

  @UseGuards(GuestSessionGuard)
  @Post('guest/mitra/chat')
  mitraChat(@Req() req: AuthedRequest, @Body() body: unknown) {
    return this.aiService.handleMitraChat(req.guest!, body);
  }

  @UseGuards(GuestSessionGuard)
  @Post('guest/mitra/message')
  mitraMessage(@Req() req: AuthedRequest, @Body() body: unknown) {
    return this.aiService.handleMitraChat(req.guest!, body);
  }

  @UseGuards(GuestSessionGuard)
  @Post('agent/mitra/message')
  agentMitraMessage(@Req() req: AuthedRequest, @Body() body: unknown) {
    return this.aiService.handleMitraChat(req.guest!, body);
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @RequirePermission('ai:read')
  @Post('ai/vyapaar/chat')
  vyapaarChat(@Req() req: AuthedRequest, @Body() body: unknown) {
    return this.aiService.handleVyapaarChat(req.merchant!, body);
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @RequirePermission('ai:write')
  @Post('ai/vyapaar/confirm/:actionId')
  confirmAction(@Req() req: AuthedRequest, @Param('actionId') actionId: string) {
    return this.aiService.confirmVyapaarAction(req.merchant!, actionId);
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @RequirePermission('ai:read')
  @Get('ai/vyapaar/sessions')
  async listVyapaarSessions(@Req() req: AuthedRequest, @Query('q') q?: string) {
    const sessions = await this.prisma.agentSession.findMany({
      where: {
        tenantId: req.merchant!.tenantId,
        agentType: 'VYAPAAR_AI',
        userId: req.merchant!.userId,
      },
      include: {
        messages: { orderBy: { createdAt: 'desc' }, take: 2 },
      },
      orderBy: { updatedAt: 'desc' },
      take: 40,
    });
    const mapped = sessions.map((s) => {
      const firstUser = [...s.messages].reverse().find((m) => m.role === 'USER');
      const lastMsg = s.messages[0];
      return {
        id: s.id,
        title: (firstUser?.content || lastMsg?.content || 'Vyapaar AI Conversation').slice(0, 60),
        lastMessage: lastMsg?.content?.slice(0, 120) || '',
        language: s.language,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    });
    if (q?.trim()) {
      const needle = q.trim().toLowerCase();
      return mapped.filter((m) => m.title.toLowerCase().includes(needle) || m.lastMessage.toLowerCase().includes(needle));
    }
    return mapped;
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @RequirePermission('ai:read')
  @Get('ai/vyapaar/sessions/:sessionId')
  async getVyapaarSession(@Req() req: AuthedRequest, @Param('sessionId') sessionId: string) {
    const session = await this.prisma.agentSession.findFirst({
      where: { id: sessionId, tenantId: req.merchant!.tenantId, agentType: 'VYAPAAR_AI', userId: req.merchant!.userId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!session) throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Conversation not found.' });
    return session;
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @RequirePermission('ai:read')
  @Delete('ai/vyapaar/sessions/:sessionId')
  async deleteVyapaarSession(@Req() req: AuthedRequest, @Param('sessionId') sessionId: string) {
    const session = await this.prisma.agentSession.findFirst({
      where: { id: sessionId, tenantId: req.merchant!.tenantId, agentType: 'VYAPAAR_AI', userId: req.merchant!.userId },
    });
    if (!session) throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Conversation not found.' });
    await this.prisma.agentSession.delete({ where: { id: session.id } });
    return { deleted: true, id: session.id };
  }
}
