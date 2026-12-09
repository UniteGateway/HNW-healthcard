import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { searchSchema, zRequesterType, zUrgency, type SearchInput } from '@hnw/validation';
import { zbody, ZodPipe } from '../common/zod.pipe';
import { AuthUser, CurrentUser, Public } from '../common/auth.decorators';
import { MarketplaceService } from './marketplace.service';

const quoteSchema = z
  .object({
    resourceId: z.string(),
    pricingPlanId: z.string(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    quantity: z.number().int().min(1).max(500).default(1),
    procedureCount: z.number().int().min(1).max(500).optional(),
    requesterType: zRequesterType,
    requesterOrgId: z.string().optional(),
    urgency: zUrgency.default('ROUTINE'),
  })
  .refine((v) => v.endsAt > v.startsAt, { message: 'End must be after start', path: ['endsAt'] });

const rangeSchema = z.object({ from: z.coerce.date(), to: z.coerce.date() });

@ApiTags('marketplace (public)')
@Controller('marketplace')
export class MarketplaceController {
  constructor(private readonly svc: MarketplaceService) {}

  @Public()
  @Get('stats')
  stats() {
    return this.svc.stats();
  }

  @Public()
  @Get('search')
  search(@Query(new ZodPipe(searchSchema)) q: SearchInput) {
    return this.svc.search(q);
  }

  @Public()
  @Get('resources/:id')
  resource(@Param('id') id: string, @CurrentUser() u?: AuthUser) {
    return this.svc.resource(id, u);
  }

  @Public()
  @Get('resources/:id/availability')
  availability(@Param('id') id: string, @Query(new ZodPipe(rangeSchema)) q: z.infer<typeof rangeSchema>) {
    if (q.to <= q.from) throw new BadRequestException('Invalid range');
    return this.svc.calendar(id, q.from, q.to);
  }

  @Public()
  @Get('providers/:id')
  provider(@Param('id') id: string) {
    return this.svc.provider(id);
  }

  @Public()
  @HttpCode(200)
  @Post('quote')
  async quote(@Body(zbody(quoteSchema)) body: z.infer<typeof quoteSchema>) {
    const { quote, eligibility, capacity, checklist, intraState } = await this.svc.quote(body);
    return { quote, eligibility, capacity, checklist, intraState };
  }
}
