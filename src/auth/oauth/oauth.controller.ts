import { Controller, Get, Post, Body, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { User } from '@prisma/client';
import { AuthService } from '../auth.service';
import { AuthCodeStore } from './auth-code.store';
import { ExchangeCodeDto } from './dto/exchange-code.dto';
import { FRONTEND_URL, enabledProviders } from './oauth.config';
import { FacebookAuthGuard, GoogleAuthGuard } from './oauth.guards';

@ApiTags('auth')
@Controller('auth')
export class OAuthController {
  constructor(
    private auth: AuthService,
    private codes: AuthCodeStore,
  ) {}

  @Get('providers')
  @ApiOperation({
    summary:
      'Which social logins this server has credentials for. The client renders buttons from this rather than guessing.',
  })
  providers() {
    return enabledProviders();
  }

  // --- Google -------------------------------------------------------------

  @Get('google')
  @ApiOperation({ summary: 'Redirects to Google. Not an XHR endpoint.' })
  @UseGuards(GoogleAuthGuard)
  google() {
    // The guard redirects; this body never runs.
  }

  @Get('google/callback')
  @UseGuards(GoogleAuthGuard)
  googleCallback(@Req() req: Request, @Res() res: Response) {
    return this.handOff(req, res);
  }

  // --- Facebook -----------------------------------------------------------

  @Get('facebook')
  @ApiOperation({ summary: 'Redirects to Facebook. Not an XHR endpoint.' })
  @UseGuards(FacebookAuthGuard)
  facebook() {
    // The guard redirects; this body never runs.
  }

  @Get('facebook/callback')
  @UseGuards(FacebookAuthGuard)
  facebookCallback(@Req() req: Request, @Res() res: Response) {
    return this.handOff(req, res);
  }

  // --- Exchange -----------------------------------------------------------

  @Post('oauth/exchange')
  @ApiOperation({
    summary:
      'Trade the single-use code from the callback redirect for a JWT. The code is burned on first use.',
  })
  exchange(@Body() dto: ExchangeCodeDto) {
    return this.auth.exchangeOAuthCode(dto.code);
  }

  /**
   * The callback redirects the *browser* back to the SPA, so it cannot simply
   * return JSON. It hands over a single-use code rather than the JWT itself —
   * see AuthCodeStore for why a token must never ride in a URL.
   */
  private handOff(req: Request, res: Response) {
    const user = req.user as User | undefined;

    if (!user) {
      return res.redirect(
        `${FRONTEND_URL()}/auth/callback?error=${encodeURIComponent('Sign-in failed')}`,
      );
    }

    const code = this.codes.issue(user.id);
    return res.redirect(`${FRONTEND_URL()}/auth/callback?code=${code}`);
  }
}
