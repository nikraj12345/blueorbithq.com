import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { ReqMeta, type RequestMeta } from '../../common/http/request-meta';
import { CreatePropertyDto, ListPropertiesQuery, UpdatePropertyDto } from './dto/property.dto';
import { PropertiesService } from './properties.service';

@ApiTags('Properties')
@Controller('properties')
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get()
  list(@CurrentUser() actor: AuthUser, @Query() q: ListPropertiesQuery) {
    return this.properties.list(actor, q);
  }

  @Get('cities')
  cities() {
    return this.properties.cities();
  }

  @Get(':id')
  get(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.get(actor, id);
  }

  @Roles(Role.ADMIN, Role.TEAM_LEAD, Role.SALES)
  @Post()
  create(@CurrentUser() actor: AuthUser, @Body() dto: CreatePropertyDto, @ReqMeta() meta: RequestMeta) {
    return this.properties.create(actor, dto, meta);
  }

  @Roles(Role.ADMIN, Role.TEAM_LEAD, Role.SALES)
  @Patch(':id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePropertyDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.properties.update(actor, id, dto, meta);
  }

  @Roles(Role.ADMIN)
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.properties.remove(actor, id, meta);
  }
}
