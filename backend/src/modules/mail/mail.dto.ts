import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { MAIL_MAX_ATTACHMENTS } from './mail-attachment.util';
import { Trim } from '../../common/dto/transforms';

export class MailAttachmentBodyDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  filename!: string;

  @IsString()
  @IsNotEmpty()
  contentBase64!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  contentType?: string;
}

export class ReplyDto {
  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(50_000)
  body?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAIL_MAX_ATTACHMENTS)
  @ValidateNested({ each: true })
  @Type(() => MailAttachmentBodyDto)
  attachments?: MailAttachmentBodyDto[];
}

export class ComposeDto {
  @Trim()
  @IsEmail()
  to!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(998)
  subject!: string;

  @Trim()
  @IsString()
  @IsOptional()
  @MaxLength(50_000)
  body?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAIL_MAX_ATTACHMENTS)
  @ValidateNested({ each: true })
  @Type(() => MailAttachmentBodyDto)
  attachments?: MailAttachmentBodyDto[];
}