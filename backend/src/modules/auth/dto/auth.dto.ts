import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { LowerTrim } from '../../../common/dto/transforms';
import { PASSWORD_RULE, PASSWORD_RULE_MESSAGE } from '../../../common/security/password';

export class LoginDto {
  @LowerTrim()
  @IsEmail({}, { message: 'Enter a valid email address' })
  email: string;

  @IsString()
  @MinLength(1, { message: 'Enter your password' })
  @MaxLength(200)
  password: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  currentPassword: string;

  @IsString()
  @Matches(PASSWORD_RULE, { message: PASSWORD_RULE_MESSAGE })
  newPassword: string;
}
