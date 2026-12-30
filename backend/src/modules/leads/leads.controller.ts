import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { ReqMeta, type RequestMeta } from '../../common/http/request-meta';
import { istDateKey } from '../../common/utils/time';
import {
  AddLeadActivityDto,
  AssignLeadDto,
  BulkAssignLeadsDto,
  ChangeLeadStatusDto,
  CreateLeadDto,
  ListLeadsQuery,
  SetFollowUpDto,
  UpdateLeadDto,
} from './dto/lead.dto';
import { LeadsService } from './leads.service';

@ApiTags('Leads')
@Roles(Role.ADMIN, Role.TEAM_LEAD, Role.SALES)
@Controller('leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  list(@CurrentUser() actor: AuthUser, @Query() q: ListLeadsQuery) {
    return this.leads.list(actor, q);
  }

  @Get('counts')
  counts(@CurrentUser() actor: AuthUser) {
    return this.leads.counts(actor);
  }

  @Get('status-counts')
  statusCounts(@CurrentUser() actor: AuthUser, @Query() q: ListLeadsQuery) {
    return this.leads.statusCounts(actor, q);
  }

  @Get('check-duplicate')
  checkDuplicate(@CurrentUser() actor: AuthUser, @Query('phone') phone: string) {
    return this.leads.findDuplicate(actor, phone ?? '').then((duplicate) => ({ duplicate }));
  }

  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async export(
    @CurrentUser() actor: AuthUser,
    @Query() q: ListLeadsQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Content-Disposition', `attachment; filename="leads-${istDateKey(new Date())}.csv"`);
    return '﻿' + (await this.leads.exportCsv(actor, q)); // BOM so Excel opens UTF-8 correctly
  }

  @Post('bulk-assign')
  @HttpCode(200)
  bulkAssign(@CurrentUser() actor: AuthUser, @Body() dto: BulkAssignLeadsDto, @ReqMeta() meta: RequestMeta) {
    return this.leads.bulkAssign(actor, dto, meta);
  }

  @Get(':id')
  get(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.leads.get(actor, id);
  }

  @Post()
  create(@CurrentUser() actor: AuthUser, @Body() dto: CreateLeadDto, @ReqMeta() meta: RequestMeta) {
    return this.leads.create(actor, dto, meta);
  }

  @Patch(':id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeadDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.leads.update(actor, id, dto, meta);
  }

  @Post(':id/status')
  @HttpCode(200)
  changeStatus(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeLeadStatusDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.leads.changeStatus(actor, id, dto, meta);
  }

  @Post(':id/assign')
  @HttpCode(200)
  assign(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignLeadDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.leads.assign(actor, id, dto, meta);
  }

  @Post(':id/activities')
  addActivity(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddLeadActivityDto,
  ) {
    return this.leads.addActivity(actor, id, dto);
  }

  @Post(':id/follow-up')
  @HttpCode(200)
  setFollowUp(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetFollowUpDto,
  ) {
    return this.leads.setFollowUp(actor, id, dto);
  }

  @Post(':id/convert')
  @HttpCode(200)
  convert(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.leads.convertToCustomer(actor, id, meta);
  }

  @Roles(Role.ADMIN)
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.leads.remove(actor, id, meta);
  }
}
