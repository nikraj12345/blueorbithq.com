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
import { CustomersService } from './customers.service';
import { CreateCustomerDto, ListCustomersQuery, UpdateCustomerDto } from './dto/customer.dto';

@ApiTags('Customers')
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  list(@CurrentUser() actor: AuthUser, @Query() q: ListCustomersQuery) {
    return this.customers.list(actor, q);
  }

  @Get(':id')
  get(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.get(actor, id);
  }

  @Roles(Role.ADMIN, Role.TEAM_LEAD, Role.SALES)
  @Post()
  create(@CurrentUser() actor: AuthUser, @Body() dto: CreateCustomerDto, @ReqMeta() meta: RequestMeta) {
    return this.customers.create(actor, dto, meta);
  }

  @Roles(Role.ADMIN, Role.TEAM_LEAD, Role.SALES)
  @Patch(':id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.customers.update(actor, id, dto, meta);
  }

  @Roles(Role.ADMIN)
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.customers.remove(actor, id, meta);
  }
}
