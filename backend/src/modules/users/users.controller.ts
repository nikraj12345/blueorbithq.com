import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { ReqMeta, type RequestMeta } from '../../common/http/request-meta';
import {
  CreateUserDto,
  DeactivateUserDto,
  ListUsersQuery,
  ResetPasswordDto,
  UpdateUserDto,
} from './dto/user.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  @Get()
  list(@CurrentUser() actor: AuthUser, @Query() q: ListUsersQuery) {
    return this.users.list(actor, q);
  }

  /** People the current user can assign leads to. */
  @Roles(Role.ADMIN, Role.TEAM_LEAD, Role.SALES)
  @Get('assignable')
  assignable(@CurrentUser() actor: AuthUser) {
    return this.users.assignable(actor);
  }

  @Roles(Role.ADMIN)
  @Get('manager-options')
  managerOptions(@Query('role', new ParseEnumPipe(Role)) role: Role) {
    return this.users.managerOptions(role);
  }

  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  @Get(':id')
  get(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.get(actor, id);
  }

  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  @Get(':id/login-history')
  loginHistory(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: PaginationQueryDto,
  ) {
    return this.users.loginHistory(actor, id, q);
  }

  @Roles(Role.ADMIN)
  @Post()
  create(@CurrentUser() actor: AuthUser, @Body() dto: CreateUserDto, @ReqMeta() meta: RequestMeta) {
    return this.users.create(actor, dto, meta);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.update(actor, id, dto, meta);
  }

  @Roles(Role.ADMIN)
  @Post(':id/reset-password')
  @HttpCode(200)
  resetPassword(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetPasswordDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.resetPassword(actor, id, dto, meta);
  }

  @Roles(Role.ADMIN)
  @Post(':id/deactivate')
  @HttpCode(200)
  deactivate(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeactivateUserDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.deactivate(actor, id, dto, meta);
  }

  @Roles(Role.ADMIN)
  @Post(':id/activate')
  @HttpCode(200)
  activate(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.activate(actor, id, meta);
  }
}
