import { OmitType, PartialType } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { LowerTrim, ToBoolean, Trim } from '../../../common/dto/transforms';
import { PASSWORD_RULE, PASSWORD_RULE_MESSAGE } from '../../../common/security/password';

export class CreateUserDto {
  @Trim()
  @IsString()
  @Length(2, 100)
  name: string;

  @LowerTrim()
  @IsEmail({}, { message: 'Enter a valid email address' })
  email: string;

  @Trim()
  @IsOptional()
  @IsString()
  phone?: string;

  @IsEnum(Role)
  role: Role;

  /** Reports-to. Required for SALES (their team lead). */
  @IsOptional()
  @IsUUID()
  managerId?: string | null;

  /** Temporary password: the user must change it on first login. */
  @IsString()
  @Matches(PASSWORD_RULE, { message: PASSWORD_RULE_MESSAGE })
  password: string;

  @IsOptional()
  @IsBoolean()
  receivesMetaLeads?: boolean;
}

export class UpdateUserDto extends PartialType(OmitType(CreateUserDto, ['password'] as const)) {}

export class ResetPasswordDto {
  @IsString()
  @Matches(PASSWORD_RULE, { message: PASSWORD_RULE_MESSAGE })
  password: string;
}

export class DeactivateUserDto {
  /** Who takes over the user's open leads and customers. Required if they have any. */
  @IsOptional()
  @IsUUID()
  reassignToId?: string;
}

export class ListUsersQuery extends PaginationQueryDto {
  @Trim() @IsOptional() @IsString() q?: string;
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @IsUUID() managerId?: string;
  @ToBoolean() @IsOptional() @IsBoolean() isActive?: boolean;
}
